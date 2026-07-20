import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import jsQR from "jsqr";
import sharp from "sharp";

import { buildContactQr } from "../scripts/build-contact-qr.mjs";

const root = new URL("../", import.meta.url);
const buildScript = fileURLToPath(new URL("scripts/build-contact-qr.mjs", root));

async function decodeQr(filename) {
  return decodeQrFile(fileURLToPath(new URL(filename, root)));
}

async function decodeQrFile(filename) {
  const { data, info } = await sharp(filename)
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

test("ships a privacy-cropped scannable WeChat QR image", async () => {
  const filename = "assets/contact/wechat-qr.png";
  await access(new URL(filename, root));
  const { decoded, info } = await decodeQr(filename);
  assert.ok(decoded?.binaryData?.length > 0);
  assert.ok(info.width >= 320 && info.width <= 900);
  assert.ok(info.height >= 320 && info.height <= 900);
  assert.ok(Math.abs(info.width - info.height) <= 12);
});

test("detects a QR when a large card needs pixel preprocessing", async () => {
  const directory = await mkdtemp(join(tmpdir(), "contact-qr-test-"));
  const input = join(directory, "card.png");
  const output = join(directory, "qr.png");
  try {
    const qr = await readFile(new URL("assets/contact/wechat-qr.png", root));
    await sharp({
      create: { width: 1400, height: 1800, channels: 4, background: "white" },
    })
      .composite([{ input: qr, left: 300, top: 500 }])
      .png()
      .toFile(input);
    assert.equal((await decodeQrFile(input)).decoded, null);

    const result = await buildContactQr(input, output);

    assert.deepEqual(result, { width: 775, height: 775 });
    const original = await decodeQr("assets/contact/wechat-qr.png");
    const cropped = await decodeQrFile(output);
    assert.deepEqual(cropped.decoded?.binaryData, original.decoded?.binaryData);
    const originalPixels = await sharp(qr).raw().toBuffer();
    const croppedPixels = await sharp(output).raw().toBuffer();
    assert.deepEqual(croppedPixels, originalPixels);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("does not expose the private input filename on CLI failure", () => {
  const sentinel = "PRIVATE_CONTACT_SOURCE_SENTINEL.png";
  const result = spawnSync(process.execPath, [buildScript, "--input", sentinel], {
    encoding: "utf8",
  });

  assert.notEqual(result.status, 0);
  assert.equal(`${result.stdout}${result.stderr}`.includes(sentinel), false);
});

test("rejects non-quiet pixels adjoining the detected QR", async () => {
  const directory = await mkdtemp(join(tmpdir(), "contact-qr-quiet-test-"));
  const input = join(directory, "marked.png");
  const output = join(directory, "qr.png");
  try {
    const filename = "assets/contact/wechat-qr.png";
    const { decoded } = await decodeQr(filename);
    const points = [
      decoded.location.topLeftCorner,
      decoded.location.bottomLeftCorner,
    ];
    const markerLeft = Math.floor(Math.min(...points.map((point) => point.x))) - 10;
    const markerTop = Math.round(
      (decoded.location.topLeftCorner.y + decoded.location.bottomLeftCorner.y) / 2,
    );
    const marker = await sharp({
      create: { width: 6, height: 6, channels: 4, background: "black" },
    })
      .png()
      .toBuffer();
    await sharp(fileURLToPath(new URL(filename, root)))
      .composite([{ input: marker, left: markerLeft, top: markerTop }])
      .png()
      .toFile(input);

    await assert.rejects(buildContactQr(input, output), {
      message: "CONTACT_QR_CROP_NOT_DETECTED",
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("publishes a concise Chinese product-first repository homepage", async () => {
  const readme = await readFile(new URL("README.md", root), "utf8");
  assert.match(readme, /^# 软件主题换肤 Skill$/m);
  for (const heading of [
    "快速开始", "精选主题案例", "它能做什么", "工作流程", "支持范围与安全边界",
    "文档入口", "联系与反馈",
  ]) assert.match(readme, new RegExp(`^## ${heading}$`, "m"));

  const themes = [
    ["sakura-glass", "樱花玻璃"],
    ["cloud-paper", "云岚纸境"],
    ["amber-study", "琥珀书房"],
    ["midnight-neon", "午夜霓虹"],
    ["nebula-aurora", "星云极光"],
    ["obsidian-gold", "黑曜鎏金"],
  ];
  for (const [id, name] of themes) {
    assert.match(readme, new RegExp(name));
    assert.match(readme, new RegExp(`assets/presets/${id}/preview\\.webp`));
    await access(new URL(`assets/presets/${id}/preview.webp`, root));
  }

  assert.match(readme, /10 套/);
  assert.match(readme, /使用 cross-agent-theme，把 WorkBuddy 换成主题库里的樱花玻璃，并完成验收。/);
  assert.match(readme, /https:\/\/github\.com\/woshiwys07/);
  assert.match(readme, /https:\/\/github\.com\/woshiwys07\/cross-agent-theme-skill\/issues/);
  assert.match(readme, /assets\/contact\/wechat-qr\.png/);
  assert.doesNotMatch(readme, /(?:^|[\s("'=])[A-Z]:[\\/]|(?:file|vscode):\/\//im);
});
