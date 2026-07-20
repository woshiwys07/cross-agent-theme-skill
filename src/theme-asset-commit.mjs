import { randomUUID } from "node:crypto";
import { lstat, mkdir, open, rename, rm } from "node:fs/promises";
import { extname, join, resolve } from "node:path";

import {
  assertBoundedAssetSize,
  MAX_THEME_ASSET_BYTES,
  readBoundedHandle,
} from "./bounded-file.mjs";
import { ThemeSkillError } from "./errors.mjs";

const MEDIA_TYPES = new Map([
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".webp", "image/webp"],
  [".gif", "image/gif"],
]);

function mismatch(message, details) {
  return new ThemeSkillError("THEME_ASSET_SNAPSHOT_MISMATCH", message, details);
}

function validateSnapshot(snapshot, imageId, maxAssetBytes) {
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
    !Number.isSafeInteger(snapshot.size) ||
    !/^[0-9a-f]{64}$/.test(snapshot.sha256 ?? "")
  ) {
    throw new ThemeSkillError(
      "THEME_ASSET_SNAPSHOT_INVALID",
      "staged theme asset metadata 无效。",
      { imageId, snapshot },
    );
  }
  assertBoundedAssetSize(snapshot.size, {
    path: snapshot.path,
    role: imageId,
    maxBytes: maxAssetBytes,
  });
  return { ...snapshot, path: resolve(snapshot.path) };
}

async function assertOrdinaryPath(filename) {
  const details = await lstat(filename);
  if (!details.isFile() || details.isSymbolicLink()) {
    throw mismatch("主题资产必须是普通文件。", { path: filename });
  }
}

async function ordinaryFileExists(filename) {
  try {
    await assertOrdinaryPath(filename);
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

function assertExpected(actual, expected, path) {
  if (actual.size !== expected.size || actual.sha256 !== expected.sha256) {
    throw mismatch("主题资产与 staging snapshot metadata 不一致。", {
      path,
      expectedSize: expected.size,
      actualSize: actual.size,
      expectedSha256: expected.sha256,
      actualSha256: actual.sha256,
    });
  }
}

async function readExpectedFile(filename, expected, maxAssetBytes) {
  await assertOrdinaryPath(filename);
  const handle = await open(filename, "r");
  try {
    const actual = await readBoundedHandle(handle, {
      path: filename,
      role: expected.role,
      expectedSize: expected.size,
      maxBytes: maxAssetBytes,
      changedCode: "THEME_ASSET_SNAPSHOT_MISMATCH",
    });
    assertExpected(actual, expected, filename);
    return actual;
  } finally {
    await handle.close();
  }
}

async function readCurrentFile(filename, role, maxAssetBytes) {
  await assertOrdinaryPath(filename);
  const handle = await open(filename, "r");
  try {
    const actual = await readBoundedHandle(handle, {
      path: filename,
      role,
      maxBytes: maxAssetBytes,
      changedCode: "THEME_ASSET_SNAPSHOT_MISMATCH",
    });
    return { role, size: actual.size, sha256: actual.sha256 };
  } finally {
    await handle.close();
  }
}

async function restoreBackup(renameFile, backupPath, finalPath) {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await renameFile(backupPath, finalPath);
      return;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

export async function commitStagedThemeAsset(
  { projectDir, imageId, snapshot },
  {
    afterSourceRead = null,
    createId = randomUUID,
    renameFile = rename,
    removeFile = rm,
    maxAssetBytes = MAX_THEME_ASSET_BYTES,
  } = {},
) {
  const expected = validateSnapshot(snapshot, imageId, maxAssetBytes);
  const assetDirectory = join(resolve(projectDir), "assets");
  const finalPath = join(assetDirectory, expected.name);
  const operationId = String(createId());
  if (!/^[A-Za-z0-9-]+$/.test(operationId)) {
    throw new ThemeSkillError(
      "THEME_ASSET_SNAPSHOT_INVALID",
      "theme asset commit id 无效。",
      { imageId },
    );
  }
  const temporaryPath = join(assetDirectory, `.${imageId}-${operationId}.tmp`);
  const backupPath = join(assetDirectory, `.${imageId}-${operationId}.backup`);
  const restorePath = join(assetDirectory, `.${imageId}-${operationId}.restore.tmp`);
  let temporaryExists = false;
  let backupExists = false;
  let restoreExists = false;
  let backupExpected = null;
  let source = null;
  let destination = null;
  try {
    await mkdir(assetDirectory, { recursive: true });
    await assertOrdinaryPath(expected.path);
    source = await open(expected.path, "r");
    destination = await open(temporaryPath, "wx", 0o600);
    temporaryExists = true;
    const copied = await readBoundedHandle(source, {
      path: expected.path,
      role: expected.role,
      expectedSize: expected.size,
      destination,
      afterReadChunk: afterSourceRead,
      maxBytes: maxAssetBytes,
      changedCode: "THEME_ASSET_SNAPSHOT_MISMATCH",
    });
    assertExpected(copied, expected, expected.path);
    await destination.sync();
    await source.close();
    source = null;
    await destination.close();
    destination = null;

    await readExpectedFile(temporaryPath, expected, maxAssetBytes);
    if (await ordinaryFileExists(finalPath)) {
      backupExpected = await readCurrentFile(finalPath, imageId, maxAssetBytes);
      await renameFile(finalPath, backupPath);
      backupExists = true;
      await readExpectedFile(backupPath, backupExpected, maxAssetBytes);
    }

    try {
      await renameFile(temporaryPath, finalPath);
      temporaryExists = false;
      await readExpectedFile(finalPath, expected, maxAssetBytes);
      if (backupExists) {
        await removeFile(backupPath, { force: true });
        backupExists = false;
      }
    } catch (error) {
      await removeFile(finalPath, { force: true }).catch(() => {});
      if (backupExists) {
        let backupSource = null;
        let restoreDestination = null;
        try {
          backupSource = await open(backupPath, "r");
          restoreDestination = await open(restorePath, "wx", 0o600);
          restoreExists = true;
          const restored = await readBoundedHandle(backupSource, {
            path: backupPath,
            role: imageId,
            expectedSize: backupExpected.size,
            destination: restoreDestination,
            maxBytes: maxAssetBytes,
            changedCode: "THEME_ASSET_SNAPSHOT_MISMATCH",
          });
          assertExpected(restored, backupExpected, backupPath);
          await restoreDestination.sync();
          await backupSource.close();
          backupSource = null;
          await restoreDestination.close();
          restoreDestination = null;
          await readExpectedFile(restorePath, backupExpected, maxAssetBytes);
          await restoreBackup(renameFile, restorePath, finalPath);
          restoreExists = false;
          await readExpectedFile(finalPath, backupExpected, maxAssetBytes);
          await removeFile(backupPath, { force: true });
          backupExists = false;
        } catch (restoreError) {
          throw mismatch("新主题资产提交失败，且旧 final 恢复失败。", {
            path: finalPath,
            backupPath,
            backupExpectedSize: backupExpected.size,
            backupExpectedSha256: backupExpected.sha256,
            cause: error?.code ?? error?.message,
            restoreCause: restoreError?.code ?? restoreError?.message,
          });
        } finally {
          await backupSource?.close().catch(() => {});
          await restoreDestination?.close().catch(() => {});
        }
      }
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
    if (temporaryExists) await removeFile(temporaryPath, { force: true }).catch(() => {});
    if (restoreExists) await removeFile(restorePath, { force: true }).catch(() => {});
    if (backupExists && backupExpected) {
      const finalIsOldAsset = await readExpectedFile(
        finalPath,
        backupExpected,
        maxAssetBytes,
      ).then(() => true, () => false);
      if (finalIsOldAsset) {
        await removeFile(backupPath, { force: true }).catch(() => {});
      }
    }
  }
}
