import { createHash } from "node:crypto";
import { chmod, lstat, mkdtemp, open, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";

import { ThemeSkillError } from "./errors.mjs";

const STAGED_EXTENSIONS = new Map([
  [".png", ".png"],
  [".jpg", ".jpg"],
  [".jpeg", ".jpg"],
  [".webp", ".webp"],
  [".gif", ".gif"],
]);
const STAGED_ROLES = new Set(["hero", "texture"]);

function assetError(message, details) {
  return new ThemeSkillError("REFERENCE_ASSET_INVALID", message, details);
}

function pathKey(filename) {
  const absolute = resolve(filename);
  return process.platform === "win32" ? absolute.toLocaleLowerCase() : absolute;
}

function fileIdentity(details) {
  if (details?.dev === undefined || details?.ino === undefined || String(details.ino) === "0") {
    return null;
  }
  return `${details.dev}:${details.ino}`;
}

async function openInput(filename, role) {
  if (typeof filename !== "string" || filename.trim().length === 0 || filename.includes("\0")) {
    throw assetError("参考图和最终主题资产必须是非空文件路径。", { role, path: filename });
  }
  const absolute = resolve(filename);
  let handle;
  try {
    handle = await open(absolute, "r");
    const [canonical, details] = await Promise.all([realpath(absolute), handle.stat()]);
    if (!details.isFile()) {
      throw assetError("参考图和最终主题资产必须是普通文件。", { role, path: absolute });
    }
    return {
      role,
      path: absolute,
      canonical: pathKey(canonical),
      identity: fileIdentity(details),
      handle,
    };
  } catch (error) {
    await handle?.close().catch(() => {});
    if (error instanceof ThemeSkillError) throw error;
    throw assetError("参考图或最终主题资产不存在或无法访问。", {
      role, path: absolute, cause: error?.code ?? error?.message,
    });
  }
}

async function hashHandle(handle) {
  const hash = createHash("sha256");
  const buffer = Buffer.allocUnsafe(64 * 1024);
  let position = 0;
  while (true) {
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, position);
    if (bytesRead === 0) break;
    hash.update(buffer.subarray(0, bytesRead));
    position += bytesRead;
  }
  return hash.digest("hex");
}

function stagedFilename(asset) {
  if (!STAGED_ROLES.has(asset.role)) {
    throw assetError("最终主题资产 role 仅允许 hero 或 texture。", {
      role: asset.role, path: asset.path,
    });
  }
  const extension = STAGED_EXTENSIONS.get(extname(asset.path).toLocaleLowerCase());
  if (!extension) {
    throw assetError("最终主题资产仅支持 PNG、JPEG、WebP 或 GIF。", {
      role: asset.role, path: asset.path,
    });
  }
  return `${asset.role}${extension}`;
}

async function snapshotHandle(asset, directory) {
  const filename = join(directory, stagedFilename(asset));
  const output = await open(filename, "wx", 0o600);
  const hash = createHash("sha256");
  const buffer = Buffer.allocUnsafe(64 * 1024);
  let position = 0;
  try {
    while (true) {
      const { bytesRead } = await asset.handle.read(buffer, 0, buffer.length, position);
      if (bytesRead === 0) break;
      const chunk = buffer.subarray(0, bytesRead);
      hash.update(chunk);
      await output.write(chunk, 0, chunk.length, position);
      position += bytesRead;
    }
    await output.sync();
  } finally {
    await output.close();
  }
  const details = await lstat(filename);
  if (!details.isFile() || details.isSymbolicLink()) {
    throw assetError("staging 结果必须是普通文件。", { role: asset.role, path: filename });
  }
  return { role: asset.role, path: filename, sha256: hash.digest("hex") };
}

export async function stageDistinctReferenceAssets({ referencePath, finalAssets }) {
  if (!Array.isArray(finalAssets)) {
    throw assetError("最终主题资产必须通过统一列表校验。", { finalAssets });
  }
  const selected = finalAssets.filter((asset) => asset?.path);
  if (new Set(selected.map((asset) => asset.role)).size !== selected.length) {
    throw assetError("最终主题资产 role 不得重复。", { finalAssets });
  }

  const opened = [];
  let directory = null;
  try {
    opened.push(await openInput(referencePath, "reference"));
    for (const asset of selected) {
      opened.push(await openInput(asset.path, asset.role ?? "final"));
    }

    directory = await mkdtemp(join(tmpdir(), "theme-reference-assets-"));
    await chmod(directory, 0o700);
    const directoryDetails = await lstat(directory);
    if (!directoryDetails.isDirectory() || directoryDetails.isSymbolicLink()) {
      throw assetError("staging 根必须是进程独占的普通目录。", { path: directory });
    }

    const reference = opened[0];
    const referenceHash = await hashHandle(reference.handle);
    const assets = [];
    for (const asset of opened.slice(1)) {
      const staged = await snapshotHandle(asset, directory);
      const samePath = asset.path === reference.path || asset.canonical === reference.canonical;
      const sameIdentity = reference.identity !== null && asset.identity === reference.identity;
      const sameContent = staged.sha256 === referenceHash;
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
      assets.push({ role: staged.role, path: staged.path });
    }

    const stagingDirectory = directory;
    directory = null;
    let cleaned = false;
    return {
      directory: stagingDirectory,
      assets,
      async cleanup() {
        if (cleaned) return;
        cleaned = true;
        await rm(stagingDirectory, { recursive: true, force: true });
      },
    };
  } catch (error) {
    if (directory) await rm(directory, { recursive: true, force: true }).catch(() => {});
    if (error instanceof ThemeSkillError) throw error;
    throw assetError("无法创建最终主题资产的安全 staging 快照。", {
      cause: error?.code ?? error?.message,
    });
  } finally {
    await Promise.all(opened.map((asset) => asset.handle.close().catch(() => {})));
  }
}
