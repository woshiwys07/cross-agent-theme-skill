import { createHash } from "node:crypto";
import { lstat, mkdtemp, open, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";

import { ThemeSkillError } from "./errors.mjs";

const STAGED_FORMATS = new Map([
  [".png", { extension: ".png", mediaType: "image/png" }],
  [".jpg", { extension: ".jpg", mediaType: "image/jpeg" }],
  [".jpeg", { extension: ".jpg", mediaType: "image/jpeg" }],
  [".webp", { extension: ".webp", mediaType: "image/webp" }],
  [".gif", { extension: ".gif", mediaType: "image/gif" }],
]);
const STAGED_ROLES = new Set(["hero", "texture"]);
const STABLE_STAT_FIELDS = ["dev", "ino", "size", "mtimeNs", "ctimeNs"];

function assetError(message, details) {
  return new ThemeSkillError("REFERENCE_ASSET_INVALID", message, details);
}

function pathKey(filename) {
  const absolute = resolve(filename);
  return process.platform === "win32" ? absolute.toLocaleLowerCase() : absolute;
}

function availableStatValue(value) {
  return value !== undefined && value !== null && !(typeof value === "number" && Number.isNaN(value));
}

function stableStatsMatch(before, after) {
  return STABLE_STAT_FIELDS.every((field) => (
    !availableStatValue(before[field]) || !availableStatValue(after[field]) ||
    Object.is(before[field], after[field])
  ));
}

function fileIdentity(details) {
  if (details?.dev === undefined || details?.ino === undefined || String(details.ino) === "0") {
    return null;
  }
  return `${details.dev}:${details.ino}`;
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
    const [canonical, details] = await Promise.all([realpath(absolute), handle.stat({ bigint: true })]);
    if (!details.isFile()) {
      throw assetError("参考图和最终主题资产必须是普通文件。", { role, path: absolute });
    }
    return { role, path: absolute, canonical: pathKey(canonical), handle };
  } catch (error) {
    await handle?.close().catch(() => {});
    if (error instanceof ThemeSkillError) throw error;
    throw assetError("参考图或最终主题资产不存在或无法访问。", {
      role, path: absolute, cause: error?.code ?? error?.message,
    });
  }
}

export async function writeAll(handle, buffer, position) {
  let offset = 0;
  while (offset < buffer.length) {
    const result = await handle.write(buffer, offset, buffer.length - offset, position + offset);
    const bytesWritten = result?.bytesWritten;
    if (!Number.isInteger(bytesWritten) || bytesWritten <= 0 || bytesWritten > buffer.length - offset) {
      throw new ThemeSkillError(
        "REFERENCE_ASSET_WRITE_FAILED",
        "staging 文件写入未取得进展。",
        { bytesWritten, remaining: buffer.length - offset },
      );
    }
    offset += bytesWritten;
  }
}

async function readStableHandle(asset, { destination = null, afterReadChunk = null } = {}) {
  const before = await asset.handle.stat({ bigint: true });
  if (!before.isFile()) {
    throw assetError("参考图和最终主题资产必须是普通文件。", {
      role: asset.role, path: asset.path,
    });
  }
  const buffer = Buffer.allocUnsafe(64 * 1024);
  const readPass = async ({ output = null, afterChunk = null } = {}) => {
    const hash = createHash("sha256");
    let position = 0;
    while (true) {
      const { bytesRead } = await asset.handle.read(buffer, 0, buffer.length, position);
      if (bytesRead === 0) break;
      const chunk = buffer.subarray(0, bytesRead);
      hash.update(chunk);
      if (output) await writeAll(output, chunk, position);
      position += bytesRead;
      await afterChunk?.({ role: asset.role, path: asset.path, bytesRead: position });
    }
    return { size: position, sha256: hash.digest("hex") };
  };

  const baseline = await readPass();
  const baselineAfter = await asset.handle.stat({ bigint: true });
  if (baseline.size !== Number(before.size) || !stableStatsMatch(before, baselineAfter)) {
    throw changedDuringRead(asset, before, baselineAfter, baseline.size);
  }
  const snapshot = await readPass({ output: destination, afterChunk: afterReadChunk });
  const snapshotAfter = await asset.handle.stat({ bigint: true });
  if (
    snapshot.size !== Number(before.size) ||
    !stableStatsMatch(before, snapshotAfter) ||
    snapshot.sha256 !== baseline.sha256
  ) {
    throw changedDuringRead(asset, before, snapshotAfter, snapshot.size);
  }
  const verification = await readPass();
  const verifiedAfter = await asset.handle.stat({ bigint: true });
  if (
    verification.size !== Number(before.size) ||
    !stableStatsMatch(before, verifiedAfter) ||
    verification.sha256 !== snapshot.sha256
  ) {
    throw changedDuringRead(asset, before, verifiedAfter, verification.size);
  }
  return {
    size: snapshot.size,
    sha256: snapshot.sha256,
    identity: fileIdentity(before),
  };
}

function stagedFormat(asset) {
  if (!STAGED_ROLES.has(asset.role)) {
    throw assetError("最终主题资产 role 仅允许 hero 或 texture。", {
      role: asset.role, path: asset.path,
    });
  }
  const format = STAGED_FORMATS.get(extname(asset.path).toLocaleLowerCase());
  if (!format) {
    throw assetError("最终主题资产仅支持 PNG、JPEG、WebP 或 GIF。", {
      role: asset.role, path: asset.path,
    });
  }
  return format;
}

async function inspectStagedFile(filename, role) {
  const details = await lstat(filename);
  if (!details.isFile() || details.isSymbolicLink()) {
    throw assetError("staging 结果必须是普通文件。", { role, path: filename });
  }
  const handle = await open(filename, "r");
  try {
    return await readStableHandle({ role, path: filename, handle });
  } finally {
    await handle.close();
  }
}

async function snapshotHandle(asset, directory, dependencies) {
  const format = stagedFormat(asset);
  const name = `${asset.role}${format.extension}`;
  const filename = join(directory, name);
  const output = await open(filename, "wx", 0o600);
  let streamed;
  try {
    streamed = await readStableHandle(asset, {
      destination: output,
      afterReadChunk: dependencies.afterReadChunk,
    });
    await output.sync();
  } finally {
    await output.close();
  }
  await dependencies.afterStagedFileClosed?.({ role: asset.role, path: filename });
  const actual = await inspectStagedFile(filename, asset.role);
  if (actual.size !== streamed.size || actual.sha256 !== streamed.sha256) {
    throw new ThemeSkillError(
      "REFERENCE_ASSET_STAGING_MISMATCH",
      "关闭后的 staging 文件与流式快照不一致。",
      { role: asset.role, path: filename },
    );
  }
  return {
    role: asset.role,
    path: filename,
    name,
    mediaType: format.mediaType,
    size: actual.size,
    sha256: actual.sha256,
    identity: streamed.identity,
  };
}

export async function stageDistinctReferenceAssets({ referencePath, finalAssets }, supplied = {}) {
  if (!Array.isArray(finalAssets)) {
    throw assetError("最终主题资产必须通过统一列表校验。", { finalAssets });
  }
  const selected = finalAssets.filter((asset) => asset?.path);
  if (new Set(selected.map((asset) => asset.role)).size !== selected.length) {
    throw assetError("最终主题资产 role 不得重复。", { finalAssets });
  }
  const dependencies = {
    createStagingDirectory: mkdtemp,
    removeDirectory: rm,
    afterReadChunk: null,
    afterStagedFileClosed: null,
    ...supplied,
  };

  const opened = [];
  let directory = null;
  try {
    opened.push(await openInput(referencePath, "reference"));
    for (const asset of selected) {
      opened.push(await openInput(asset.path, asset.role ?? "final"));
    }

    directory = await dependencies.createStagingDirectory(join(tmpdir(), "theme-reference-assets-"));
    const directoryDetails = await lstat(directory);
    if (!directoryDetails.isDirectory() || directoryDetails.isSymbolicLink()) {
      throw assetError("staging 根必须是新建的普通目录。", { path: directory });
    }

    const reference = opened[0];
    const referenceSnapshot = await readStableHandle(reference, {
      afterReadChunk: dependencies.afterReadChunk,
    });
    const assets = [];
    for (const asset of opened.slice(1)) {
      const staged = await snapshotHandle(asset, directory, dependencies);
      const samePath = asset.path === reference.path || asset.canonical === reference.canonical;
      const sameIdentity = referenceSnapshot.identity !== null &&
        staged.identity === referenceSnapshot.identity;
      const sameContent = staged.sha256 === referenceSnapshot.sha256;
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
          },
        );
      }
      const { identity, ...metadata } = staged;
      assets.push(metadata);
    }

    const stagingDirectory = directory;
    directory = null;
    let cleaned = false;
    let inflight = null;
    return {
      directory: stagingDirectory,
      assets,
      async cleanup() {
        if (cleaned) return;
        if (!inflight) {
          inflight = dependencies.removeDirectory(
            stagingDirectory,
            { recursive: true, force: true },
          ).then(() => {
            cleaned = true;
          }).finally(() => {
            inflight = null;
          });
        }
        return inflight;
      },
    };
  } catch (error) {
    if (directory) {
      await dependencies.removeDirectory(directory, { recursive: true, force: true }).catch(() => {});
    }
    if (error instanceof ThemeSkillError) throw error;
    throw assetError("无法创建最终主题资产的安全 staging 快照。", {
      cause: error?.code ?? error?.message,
    });
  } finally {
    await Promise.all(opened.map((asset) => asset.handle.close().catch(() => {})));
  }
}
