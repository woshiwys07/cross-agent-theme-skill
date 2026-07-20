#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import { mkdir, rename, rm } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import jsQR from "jsqr";
import sharp from "sharp";

const DEFAULT_OUTPUT = resolve("assets/contact/wechat-qr.png");

async function decodeQr(image) {
  const { data, info } = await image
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const decoded = jsQR(
    new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength),
    info.width,
    info.height,
    { inversionAttempts: "attemptBoth" },
  );
  return { decoded, info };
}

async function readQr(filename, { preprocess = true } = {}) {
  let result = await decodeQr(sharp(filename));
  if (
    preprocess &&
    (!result.decoded?.location || !result.decoded.binaryData?.length)
  ) {
    const candidate = await sharp(filename)
      .greyscale()
      .threshold(128)
      .toColourspace("srgb")
      .png()
      .toBuffer();
    result = await decodeQr(sharp(candidate));
  }
  const { decoded, info } = result;
  if (!decoded?.location || !decoded.binaryData?.length) {
    throw new Error("CONTACT_QR_NOT_DETECTED");
  }
  return { decoded, info };
}

function qrBounds(location) {
  const points = [
    location.topLeftCorner,
    location.topRightCorner,
    location.bottomLeftCorner,
    location.bottomRightCorner,
  ];
  const minX = Math.floor(Math.min(...points.map((point) => point.x)));
  const minY = Math.floor(Math.min(...points.map((point) => point.y)));
  const maxX = Math.ceil(Math.max(...points.map((point) => point.x)));
  const maxY = Math.ceil(Math.max(...points.map((point) => point.y)));
  return { minX, minY, maxX, maxY };
}

function* cropBoxes(bounds, width, height) {
  const { minX, minY, maxX, maxY } = bounds;
  const qrSide = Math.max(maxX - minX, maxY - minY);
  const quiet = quietSize(bounds);
  const minimumSide = Math.max(320, qrSide + 2 * quiet);
  const maximumSide = Math.min(900, width, height);
  const seen = new Set();
  for (const exhaustive of [false, true]) {
    const sideStep = exhaustive ? 1 : 5;
    for (let side = minimumSide; side <= maximumSide; side += sideStep) {
      const leftMin = Math.max(0, maxX + quiet - side);
      const leftMax = Math.min(minX - quiet, width - side);
      const topMin = Math.max(0, maxY + quiet - side);
      const topMax = Math.min(minY - quiet, height - side);
      if (leftMin > leftMax || topMin > topMax) continue;
      const lefts = exhaustive
        ? integerRange(leftMin, leftMax)
        : uniqueIntegers([leftMin, leftMax, (leftMin + leftMax) / 2]);
      const tops = exhaustive
        ? integerRange(topMin, topMax)
        : uniqueIntegers([topMin, topMax, (topMin + topMax) / 2]);
      for (const left of lefts) {
        for (const top of tops) {
          const key = `${left}:${top}:${side}`;
          if (seen.has(key)) continue;
          seen.add(key);
          yield { left, top, width: side, height: side };
        }
      }
    }
  }
}

function quietSize(bounds) {
  return Math.max(
    20,
    Math.ceil(Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) * 0.025),
  );
}

function uniqueIntegers(values) {
  return [...new Set(values.map((value) => Math.round(value)))];
}

function integerRange(minimum, maximum) {
  return Array.from({ length: maximum - minimum + 1 }, (_, index) => minimum + index);
}

async function hasCleanQuietZone(filename, box, bounds) {
  const { data, info } = await sharp(filename)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const qrLeft = bounds.minX - box.left;
  const qrTop = bounds.minY - box.top;
  const qrRight = bounds.maxX - box.left;
  const qrBottom = bounds.maxY - box.top;
  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      if (x >= qrLeft && x < qrRight && y >= qrTop && y < qrBottom) continue;
      const offset = (y * info.width + x) * info.channels;
      if (data[offset] < 245 || data[offset + 1] < 245 || data[offset + 2] < 245) {
        return false;
      }
    }
  }
  return true;
}

async function buildContactQrUnsafe(inputFilename, outputFilename) {
  const source = resolve(inputFilename);
  const destination = resolve(outputFilename);
  const first = await readQr(source);
  const bounds = qrBounds(first.decoded.location);
  const quiet = quietSize(bounds);
  const requiredQuietBox = {
    left: bounds.minX - quiet,
    top: bounds.minY - quiet,
    width: bounds.maxX - bounds.minX + 2 * quiet,
    height: bounds.maxY - bounds.minY + 2 * quiet,
  };
  if (
    requiredQuietBox.left < 0 ||
    requiredQuietBox.top < 0 ||
    requiredQuietBox.left + requiredQuietBox.width > first.info.width ||
    requiredQuietBox.top + requiredQuietBox.height > first.info.height
  ) {
    throw new Error("CONTACT_QR_CROP_NOT_DETECTED");
  }
  const requiredQuietPixels = await sharp(source)
    .extract(requiredQuietBox)
    .png()
    .toBuffer();
  if (!(await hasCleanQuietZone(requiredQuietPixels, requiredQuietBox, bounds))) {
    throw new Error("CONTACT_QR_CROP_NOT_DETECTED");
  }
  const boxes = cropBoxes(bounds, first.info.width, first.info.height);
  const temporary = `${destination}.${randomUUID()}.tmp.png`;
  await mkdir(dirname(destination), { recursive: true });
  try {
    for (const box of boxes) {
      await sharp(source)
        .extract(box)
        .png({ compressionLevel: 9, palette: false })
        .toFile(temporary);
      if (!(await hasCleanQuietZone(temporary, box, bounds))) continue;
      let second;
      try {
        second = await readQr(temporary, { preprocess: false });
      } catch (error) {
        if (error.message === "CONTACT_QR_NOT_DETECTED") continue;
        throw error;
      }
      assertSamePayload(first.decoded.binaryData, second.decoded.binaryData);
      await rename(temporary, destination);
      return { width: second.info.width, height: second.info.height };
    }
    throw new Error("CONTACT_QR_CROP_NOT_DETECTED");
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function buildContactQr(inputFilename, outputFilename = DEFAULT_OUTPUT) {
  try {
    return await buildContactQrUnsafe(inputFilename, outputFilename);
  } catch (error) {
    if (error instanceof Error && /^CONTACT_QR_[A-Z_]+$/.test(error.message)) {
      throw error;
    }
    throw new Error("CONTACT_QR_PROCESSING_FAILED");
  }
}

function assertSamePayload(first, second) {
  if (first.length !== second.length || first.some((value, index) => value !== second[index])) {
    throw new Error("CONTACT_QR_PAYLOAD_CHANGED");
  }
}

async function runCli() {
  const { values } = parseArgs({
    options: {
      input: { type: "string" },
      output: { type: "string", default: DEFAULT_OUTPUT },
    },
  });
  if (!values.input) throw new Error("CONTACT_QR_INPUT_REQUIRED");
  const result = await buildContactQr(values.input, values.output);
  process.stdout.write(`${JSON.stringify({ ok: true, output: "assets/contact/wechat-qr.png", ...result })}\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  runCli().catch((error) => {
    const code =
      error instanceof Error && /^CONTACT_QR_[A-Z_]+$/.test(error.message)
        ? error.message
        : "CONTACT_QR_PROCESSING_FAILED";
    process.stderr.write(`${code}\n`);
    process.exitCode = 1;
  });
}
