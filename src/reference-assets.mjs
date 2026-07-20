import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { resolve } from "node:path";

import { ThemeSkillError } from "./errors.mjs";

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

async function sha256(filename, role) {
  const hash = createHash("sha256");
  try {
    for await (const chunk of createReadStream(filename)) hash.update(chunk);
  } catch (error) {
    throw assetError("无法读取参考图或最终主题资产。", {
      role, path: filename, cause: error?.code ?? error?.message,
    });
  }
  return hash.digest("hex");
}

async function inspectFile(filename, role) {
  if (typeof filename !== "string" || filename.trim().length === 0 || filename.includes("\0")) {
    throw assetError("参考图和最终主题资产必须是非空文件路径。", { role, path: filename });
  }
  const absolute = resolve(filename);
  let canonical;
  let details;
  try {
    canonical = await realpath(absolute);
    details = await stat(absolute);
  } catch (error) {
    throw assetError("参考图或最终主题资产不存在或无法访问。", {
      role, path: absolute, cause: error?.code ?? error?.message,
    });
  }
  if (!details.isFile()) {
    throw assetError("参考图和最终主题资产必须是普通文件。", { role, path: absolute });
  }
  return {
    role,
    path: absolute,
    canonical: pathKey(canonical),
    identity: fileIdentity(details),
    sha256: await sha256(absolute, role),
  };
}

export async function assertDistinctReferenceAssets({ referencePath, finalAssets }) {
  if (!Array.isArray(finalAssets)) {
    throw assetError("最终主题资产必须通过统一列表校验。", { finalAssets });
  }
  const reference = await inspectFile(referencePath, "reference");
  const finals = [];
  for (const asset of finalAssets) {
    if (!asset?.path) continue;
    finals.push(await inspectFile(asset.path, asset.role ?? "final"));
  }
  for (const asset of finals) {
    const samePath = asset.path === reference.path || asset.canonical === reference.canonical;
    const sameIdentity = reference.identity !== null && asset.identity === reference.identity;
    const sameContent = asset.sha256 === reference.sha256;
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
  }
  return finals;
}
