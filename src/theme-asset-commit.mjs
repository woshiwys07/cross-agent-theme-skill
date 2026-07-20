import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, open, rename, rm } from "node:fs/promises";
import { extname, join, resolve } from "node:path";

import { ThemeSkillError } from "./errors.mjs";
import { writeAll } from "./reference-assets.mjs";

const MEDIA_TYPES = new Map([
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".webp", "image/webp"],
  [".gif", "image/gif"],
]);

function mismatch(message, details) {
  return new ThemeSkillError("THEME_ASSET_SNAPSHOT_MISMATCH", message, details);
}

function validateSnapshot(snapshot, imageId) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    throw new ThemeSkillError(
      "THEME_ASSET_SNAPSHOT_INVALID",
      "staged theme asset 必须包含完整 snapshot metadata。",
      { imageId },
    );
  }
  const extension = extname(snapshot.name ?? "").toLocaleLowerCase();
  const expectedMediaType = MEDIA_TYPES.get(extension);
  if (
    snapshot.role !== imageId || snapshot.name !== `${imageId}${extension}` ||
    !expectedMediaType || snapshot.mediaType !== expectedMediaType ||
    typeof snapshot.path !== "string" || snapshot.path.trim().length === 0 ||
    !Number.isSafeInteger(snapshot.size) || snapshot.size < 0 ||
    !/^[0-9a-f]{64}$/.test(snapshot.sha256 ?? "")
  ) {
    throw new ThemeSkillError(
      "THEME_ASSET_SNAPSHOT_INVALID",
      "staged theme asset metadata 无效。",
      { imageId, snapshot },
    );
  }
  return { ...snapshot, path: resolve(snapshot.path) };
}

async function hashOrdinaryFile(filename) {
  const details = await lstat(filename);
  if (!details.isFile() || details.isSymbolicLink()) {
    throw mismatch("目标主题资产必须是普通文件。", { path: filename });
  }
  const handle = await open(filename, "r");
  const hash = createHash("sha256");
  const buffer = Buffer.allocUnsafe(64 * 1024);
  let position = 0;
  try {
    while (true) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, position);
      if (bytesRead === 0) break;
      hash.update(buffer.subarray(0, bytesRead));
      position += bytesRead;
    }
  } finally {
    await handle.close();
  }
  return { size: position, sha256: hash.digest("hex") };
}

function assertExpected(actual, expected, path) {
  if (actual.size !== expected.size || actual.sha256 !== expected.sha256) {
    throw mismatch("目标主题资产与 staging snapshot metadata 不一致。", {
      path,
      expectedSize: expected.size,
      actualSize: actual.size,
      expectedSha256: expected.sha256,
      actualSha256: actual.sha256,
    });
  }
}

export async function commitStagedThemeAsset(
  { projectDir, imageId, snapshot },
  { afterSourceRead = null, createId = randomUUID } = {},
) {
  const expected = validateSnapshot(snapshot, imageId);
  const assetDirectory = join(resolve(projectDir), "assets");
  const finalPath = join(assetDirectory, expected.name);
  const temporaryPath = join(assetDirectory, `.${imageId}-${createId()}.tmp`);
  let temporaryExists = false;
  let source = null;
  let destination = null;
  try {
    await mkdir(assetDirectory, { recursive: true });
    source = await open(expected.path, "r");
    destination = await open(temporaryPath, "wx", 0o600);
    temporaryExists = true;
    const buffer = Buffer.allocUnsafe(64 * 1024);
    let position = 0;
    while (true) {
      const { bytesRead } = await source.read(buffer, 0, buffer.length, position);
      if (bytesRead === 0) break;
      await writeAll(destination, buffer.subarray(0, bytesRead), position);
      position += bytesRead;
      await afterSourceRead?.({ path: expected.path, bytesRead: position });
    }
    await destination.sync();
    await source.close();
    source = null;
    await destination.close();
    destination = null;

    assertExpected(await hashOrdinaryFile(temporaryPath), expected, temporaryPath);
    await rm(finalPath, { force: true });
    await rename(temporaryPath, finalPath);
    temporaryExists = false;
    try {
      assertExpected(await hashOrdinaryFile(finalPath), expected, finalPath);
    } catch (error) {
      await rm(finalPath, { force: true }).catch(() => {});
      throw error;
    }
    return `assets/${expected.name}`;
  } catch (error) {
    if (error instanceof ThemeSkillError) throw error;
    throw mismatch("无法按 snapshot metadata 提交主题资产。", {
      path: expected.path,
      cause: error?.code ?? error?.message,
    });
  } finally {
    await source?.close().catch(() => {});
    await destination?.close().catch(() => {});
    if (temporaryExists) await rm(temporaryPath, { force: true }).catch(() => {});
  }
}
