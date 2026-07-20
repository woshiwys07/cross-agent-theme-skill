import { lstat, mkdtemp, open, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";

import {
  MAX_THEME_ASSET_BYTES,
  readBoundedHandle,
  writeAll,
} from "./bounded-file.mjs";
import { ThemeSkillError } from "./errors.mjs";

export { MAX_THEME_ASSET_BYTES, readBoundedHandle, writeAll } from "./bounded-file.mjs";

const STAGED_FORMATS = new Map([
  [".png", { extension: ".png", mediaType: "image/png" }],
  [".jpg", { extension: ".jpg", mediaType: "image/jpeg" }],
  [".jpeg", { extension: ".jpg", mediaType: "image/jpeg" }],
  [".webp", { extension: ".webp", mediaType: "image/webp" }],
  [".gif", { extension: ".gif", mediaType: "image/gif" }],
]);
const STAGED_ROLES = new Set(["hero", "texture"]);
const CLEANUP_ATTEMPTS = 3;

function assetError(message, details) {
  return new ThemeSkillError("REFERENCE_ASSET_INVALID", message, details);
}

function errorDetails(error) {
  return {
    code: error?.code ?? null,
    message: error?.message ?? String(error),
    details: error?.details ?? null,
  };
}

function cleanupFailure(stagingRoot, attempts, cleanupError, originalError = null) {
  return new ThemeSkillError(
    "REFERENCE_ASSET_CLEANUP_FAILED",
    "参考资产 staging 清理失败。",
    {
      stagingRoot,
      attempts,
      cleanupError: errorDetails(cleanupError),
      ...(originalError ? { originalError: errorDetails(originalError) } : {}),
    },
  );
}

async function removeStagingRoot(stagingRoot, removeDirectory, originalError = null) {
  let lastError = null;
  for (let attempt = 1; attempt <= CLEANUP_ATTEMPTS; attempt += 1) {
    try {
      await removeDirectory(stagingRoot, { recursive: true, force: true });
      return;
    } catch (error) {
      lastError = error;
    }
  }
  throw cleanupFailure(stagingRoot, CLEANUP_ATTEMPTS, lastError, originalError);
}

export function combineReferenceCleanupError(cleanupError, originalError) {
  const stagingRoot = cleanupError?.details?.stagingRoot ?? null;
  const attempts = cleanupError?.details?.attempts ?? CLEANUP_ATTEMPTS;
  const underlyingCleanup = cleanupError?.details?.cleanupError ?? errorDetails(cleanupError);
  return new ThemeSkillError(
    "REFERENCE_ASSET_CLEANUP_FAILED",
    cleanupError?.message ?? "参考资产 staging 清理失败。",
    {
      stagingRoot,
      attempts,
      cleanupError: underlyingCleanup,
      originalError: errorDetails(originalError),
    },
  );
}

function pathKey(filename) {
  const absolute = resolve(filename);
  return process.platform === "win32" ? absolute.toLocaleLowerCase() : absolute;
}

function changedDuringRead(asset, before, after, bytesRead) {
  return new ThemeSkillError(
    "REFERENCE_ASSET_CHANGED_DURING_READ",
    "参考图或最终主题资产在生成快照期间发生变化。",
    {
      role: asset.role,
      path: asset.path,
      expectedSize: Number(before.size),
      bytesRead,
      finalSize: Number(after.size),
    },
  );
}

async function openInput(filename, role) {
  if (typeof filename !== "string" || filename.trim().length === 0 || filename.includes("\0")) {
    throw assetError("参考图和最终主题资产必须是非空文件路径。", { role, path: filename });
  }
  const absolute = resolve(filename);
  let handle;
  try {
    handle = await open(absolute, "r");
    const [canonical, details] = await Promise.all([
      realpath(absolute),
      handle.stat({ bigint: true }),
    ]);
    if (!details.isFile()) {
      throw assetError("参考图和最终主题资产必须是普通文件。", { role, path: absolute });
    }
    return {
      role,
      path: absolute,
      canonical: pathKey(canonical),
      handle,
    };
  } catch (error) {
    await handle?.close().catch(() => {});
    if (error instanceof ThemeSkillError) throw error;
    throw assetError("参考图或最终主题资产不存在或无法访问。", {
      role,
      path: absolute,
      cause: error?.code ?? error?.message,
    });
  }
}

async function readStableHandle(
  asset,
  {
    destination = null,
    afterReadChunk = null,
    captureBytes = false,
    onCapturedBytes = null,
    maxBytes = MAX_THEME_ASSET_BYTES,
  } = {},
) {
  const before = await asset.handle.stat({ bigint: true });
  const options = {
    path: asset.path,
    role: asset.role,
    expectedSize: Number(before.size),
    expectedStat: before,
    maxBytes,
  };
  let snapshot = null;
  let bytesTransferred = false;
  try {
    const baseline = await readBoundedHandle(asset.handle, options);
    snapshot = await readBoundedHandle(asset.handle, {
      ...options,
      destination,
      afterReadChunk,
      captureBytes,
      onCapturedBytes,
    });
    const verification = await readBoundedHandle(asset.handle, options);
    if (baseline.sha256 !== snapshot.sha256 || verification.sha256 !== snapshot.sha256) {
      throw changedDuringRead(asset, before, verification.stat, verification.size);
    }
    const result = {
      size: snapshot.size,
      sha256: snapshot.sha256,
      identity: snapshot.identity,
      ...(snapshot.bytes ? { bytes: snapshot.bytes } : {}),
    };
    bytesTransferred = true;
    return result;
  } finally {
    if (snapshot?.bytes && !bytesTransferred) snapshot.bytes.fill(0);
  }
}

function stagedFormat(asset, allowedRoles = STAGED_ROLES) {
  if (!allowedRoles.has(asset.role)) {
    throw assetError("最终主题资产 role 仅允许 hero 或 texture。", {
      role: asset.role,
      path: asset.path,
    });
  }
  const format = STAGED_FORMATS.get(extname(asset.path).toLocaleLowerCase());
  if (!format) {
    throw assetError("主题资产仅支持 PNG、JPEG、WebP 或 GIF。", {
      role: asset.role,
      path: asset.path,
    });
  }
  return format;
}

async function inspectStagedFile(filename, role, expectedSize, dependencies) {
  const details = await lstat(filename);
  if (!details.isFile() || details.isSymbolicLink()) {
    throw assetError("staging 结果必须是普通文件。", { role, path: filename });
  }
  const handle = await open(filename, "r");
  try {
    const actual = await readStableHandle(
      { role, path: filename, handle },
      { maxBytes: dependencies.maxAssetBytes },
    );
    if (actual.size !== expectedSize) {
      throw new ThemeSkillError(
        "REFERENCE_ASSET_STAGING_MISMATCH",
        "关闭后的 staging 文件与流式快照大小不一致。",
        { role, path: filename, expectedSize, actualSize: actual.size },
      );
    }
    return actual;
  } finally {
    await handle.close();
  }
}

async function snapshotHandle(asset, directory, dependencies, outputRole = asset.role) {
  const allowedRoles = outputRole === "reference"
    ? new Set(["reference"])
    : STAGED_ROLES;
  const format = stagedFormat({ ...asset, role: outputRole }, allowedRoles);
  const name = `${outputRole}${format.extension}`;
  const filename = join(directory, name);
  let streamed = null;
  let bytesTransferred = false;
  try {
    const output = await open(filename, "wx", 0o600);
    try {
      streamed = await readStableHandle(asset, {
        destination: output,
        afterReadChunk: dependencies.afterReadChunk,
        captureBytes: outputRole === "reference",
        onCapturedBytes: outputRole === "reference"
          ? dependencies.onReferenceBytesCaptured
          : null,
        maxBytes: dependencies.maxAssetBytes,
      });
      await output.sync();
    } finally {
      await output.close();
    }
    await dependencies.afterStagedFileClosed?.({ role: outputRole, path: filename });
    const actual = await inspectStagedFile(filename, outputRole, streamed.size, dependencies);
    if (actual.sha256 !== streamed.sha256) {
      throw new ThemeSkillError(
        "REFERENCE_ASSET_STAGING_MISMATCH",
        "关闭后的 staging 文件与流式快照不一致。",
        { role: outputRole, path: filename },
      );
    }
    const result = {
      role: outputRole,
      path: filename,
      name,
      mediaType: format.mediaType,
      size: actual.size,
      sha256: actual.sha256,
      identity: streamed.identity,
      ...(streamed.bytes ? { bytes: streamed.bytes } : {}),
    };
    bytesTransferred = true;
    return result;
  } finally {
    if (streamed?.bytes && !bytesTransferred) streamed.bytes.fill(0);
  }
}

function selectedFinalAssets(finalAssets) {
  if (!Array.isArray(finalAssets)) {
    throw assetError("最终主题资产必须通过统一列表校验。", { finalAssets });
  }
  const selected = finalAssets.filter((asset) => asset?.path);
  if (new Set(selected.map((asset) => asset.role)).size !== selected.length) {
    throw assetError("最终主题资产 role 不得重复。", { finalAssets });
  }
  return selected;
}

function publicMetadata(snapshot) {
  const { identity, bytes, ...metadata } = snapshot;
  return metadata;
}

async function assertReferenceSnapshotIntact(snapshot, dependencies) {
  let actual;
  try {
    actual = await inspectStagedFile(
      snapshot.path,
      "reference",
      snapshot.size,
      dependencies,
    );
  } catch (error) {
    if (error?.code === "REFERENCE_ASSET_STAGING_MISMATCH") throw error;
    throw new ThemeSkillError(
      "REFERENCE_ASSET_STAGING_MISMATCH",
      "reference staging snapshot 在最终资产提交前已被删除或替换。",
      {
        role: "reference",
        path: snapshot.path,
        cause: error?.code ?? error?.message,
      },
    );
  }
  if (actual.sha256 !== snapshot.sha256) {
    throw new ThemeSkillError(
      "REFERENCE_ASSET_STAGING_MISMATCH",
      "reference staging snapshot 在最终资产提交前已被替换。",
      {
        role: "reference",
        path: snapshot.path,
        expectedSize: snapshot.size,
        actualSize: actual.size,
        expectedSha256: snapshot.sha256,
        actualSha256: actual.sha256,
      },
    );
  }
}

function dependenciesWithDefaults(supplied) {
  return {
    createStagingDirectory: mkdtemp,
    removeDirectory: rm,
    afterReadChunk: null,
    afterStagedFileClosed: null,
    onReferenceBytesCaptured: null,
    maxAssetBytes: MAX_THEME_ASSET_BYTES,
    ...supplied,
  };
}

export async function createReferenceAssetSession({ referencePath }, supplied = {}) {
  const dependencies = dependenciesWithDefaults(supplied);
  let directory = null;
  let referenceInput = null;
  let unownedReferenceBytes = null;
  try {
    referenceInput = await openInput(referencePath, "reference");
    directory = await dependencies.createStagingDirectory(
      join(tmpdir(), "theme-reference-assets-"),
    );
    const directoryDetails = await lstat(directory);
    if (!directoryDetails.isDirectory() || directoryDetails.isSymbolicLink()) {
      throw assetError("staging 根必须是新建的普通目录。", { path: directory });
    }
    const capturedReference = await snapshotHandle(
      referenceInput,
      directory,
      dependencies,
      "reference",
    );
    const { bytes: verifiedReferenceBytes, ...referenceSnapshot } = capturedReference;
    unownedReferenceBytes = verifiedReferenceBytes;
    const referenceOriginal = {
      path: referenceInput.path,
      canonical: referenceInput.canonical,
      identity: referenceSnapshot.identity,
    };
    const stagingDirectory = directory;
    directory = null;
    let cleaned = false;
    let inflight = null;
    let referenceBytes = unownedReferenceBytes;

    const session = {
      directory: stagingDirectory,
      reference: publicMetadata(referenceSnapshot),
      takeReferenceBytes() {
        if (!referenceBytes) {
          throw new ThemeSkillError(
            "REFERENCE_ASSET_BYTES_UNAVAILABLE",
            "reference snapshot bytes 只能读取一次。",
            { path: referenceSnapshot.path },
          );
        }
        const bytes = referenceBytes;
        referenceBytes = null;
        return bytes;
      },
      async stageFinalAssets(finalAssets) {
        const opened = [];
        try {
          for (const asset of selectedFinalAssets(finalAssets)) {
            opened.push(await openInput(asset.path, asset.role ?? "final"));
          }
          const assets = [];
          for (const asset of opened) {
            const staged = await snapshotHandle(asset, stagingDirectory, dependencies);
            const samePath = pathKey(asset.path) === pathKey(referenceOriginal.path) ||
              asset.canonical === referenceOriginal.canonical;
            const sameIdentity = referenceOriginal.identity !== null &&
              staged.identity === referenceOriginal.identity;
            const sameContent = staged.size === referenceSnapshot.size &&
              staged.sha256 === referenceSnapshot.sha256;
            if (samePath || sameIdentity || sameContent) {
              throw new ThemeSkillError(
                "REFERENCE_ASSET_REUSE_FORBIDDEN",
                "参考图不得作为或复制为任何最终主题资产。",
                {
                  role: asset.role,
                  path: asset.path,
                  samePath,
                  sameIdentity,
                  sameContent,
                  referenceSha256: referenceSnapshot.sha256,
                  assetSha256: staged.sha256,
                },
              );
            }
            assets.push(publicMetadata(staged));
          }
          await assertReferenceSnapshotIntact(referenceSnapshot, dependencies);
          return assets;
        } finally {
          await Promise.all(opened.map((asset) => asset.handle.close().catch(() => {})));
        }
      },
      async cleanup() {
        if (cleaned) return;
        if (!inflight) {
          inflight = removeStagingRoot(
            stagingDirectory,
            dependencies.removeDirectory,
          ).then(() => {
            cleaned = true;
            referenceBytes?.fill(0);
            referenceBytes = null;
          }).finally(() => {
            inflight = null;
          });
        }
        return inflight;
      },
    };
    unownedReferenceBytes = null;
    return session;
  } catch (error) {
    if (directory) {
      await removeStagingRoot(directory, dependencies.removeDirectory, error);
    }
    if (error instanceof ThemeSkillError) throw error;
    throw assetError("无法创建参考资产 session。", {
      cause: error?.code ?? error?.message,
    });
  } finally {
    unownedReferenceBytes?.fill(0);
    await referenceInput?.handle.close().catch(() => {});
  }
}

export async function stageDistinctReferenceAssets(
  { referencePath, finalAssets },
  supplied = {},
) {
  const session = await createReferenceAssetSession({ referencePath }, supplied);
  try {
    const assets = await session.stageFinalAssets(finalAssets);
    return { ...session, assets };
  } catch (error) {
    try {
      await session.cleanup();
    } catch (cleanupError) {
      throw combineReferenceCleanupError(cleanupError, error);
    }
    throw error;
  }
}
