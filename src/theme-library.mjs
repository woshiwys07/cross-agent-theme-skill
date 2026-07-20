import { lstat, readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { assertContract } from "./contracts.mjs";
import { ThemeSkillError } from "./errors.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const REGISTRY = new URL("../registry/themes.json", import.meta.url);
const PRESET_ROOT = resolve(ROOT, "assets", "presets");

const normalize = (value) => String(value).trim().toLocaleLowerCase();

function isOutside(root, filename) {
  const path = relative(root, filename);
  return path === "" || path === ".." || path.startsWith(`..${sep}`) || isAbsolute(path);
}

function pathKey(filename) {
  const absolute = resolve(filename);
  return process.platform === "win32" ? absolute.toLocaleLowerCase() : absolute;
}

function filesystemError(code, message, details) {
  return new ThemeSkillError(code, message, details);
}

async function ordinaryDirectory(filename, code, label) {
  let details;
  let canonical;
  try {
    details = await lstat(filename);
    canonical = await realpath(filename);
  } catch (error) {
    throw filesystemError(code, `${label}不存在或无法访问。`, {
      path: filename, cause: error?.code ?? error?.message,
    });
  }
  if (details.isSymbolicLink() || !details.isDirectory() || pathKey(canonical) !== pathKey(filename)) {
    throw filesystemError(code, `${label}必须是未经过 symlink、junction 或 reparse 的普通目录。`, {
      path: filename, canonical,
    });
  }
  return canonical;
}

async function validatePackRoot(presetRoot, packRoot) {
  const canonicalPresetRoot = await ordinaryDirectory(
    presetRoot, "THEME_PRESET_ROOT_INVALID", "canonical presets root",
  );
  if (isOutside(presetRoot, packRoot)) {
    throw filesystemError(
      "THEME_PACK_DIRECTORY_OUTSIDE_ROOT",
      "Theme Pack 目录必须严格位于 canonical presets root 内。",
      { presetRoot, packRoot },
    );
  }
  let current = presetRoot;
  for (const part of relative(presetRoot, packRoot).split(sep).filter(Boolean)) {
    current = join(current, part);
    await ordinaryDirectory(current, "THEME_PACK_DIRECTORY_INVALID", "Theme Pack 目录链");
  }
  const canonicalPackRoot = await realpath(packRoot);
  if (isOutside(canonicalPresetRoot, canonicalPackRoot)) {
    throw filesystemError(
      "THEME_PACK_DIRECTORY_OUTSIDE_ROOT",
      "Theme Pack 真实目录越过 canonical presets root。",
      { presetRoot: canonicalPresetRoot, packRoot: canonicalPackRoot },
    );
  }
  return canonicalPackRoot;
}

export async function resolveTrustedThemeAsset(packRoot, assetPath) {
  if (typeof assetPath !== "string" || assetPath.trim().length === 0 || isAbsolute(assetPath)) {
    throw new ThemeSkillError(
      "THEME_PACK_ASSET_OUTSIDE_ROOT",
      "Theme Pack 资产必须是包目录内的非空相对路径。",
      { packRoot, assetPath },
    );
  }
  const trustedRoot = resolve(packRoot);
  const presetRoot = PRESET_ROOT;
  const filename = resolve(trustedRoot, assetPath);
  if (isOutside(trustedRoot, filename)) {
    throw new ThemeSkillError(
      "THEME_PACK_ASSET_OUTSIDE_ROOT",
      "Theme Pack 资产路径越过受信任包目录。",
      { packRoot: trustedRoot, assetPath },
    );
  }
  const canonicalPackRoot = await validatePackRoot(presetRoot, trustedRoot);
  const parts = relative(trustedRoot, filename).split(sep).filter(Boolean);
  let current = trustedRoot;
  for (let index = 0; index < parts.length; index += 1) {
    current = join(current, parts[index]);
    const final = index === parts.length - 1;
    let details;
    let canonical;
    try {
      details = await lstat(current);
      canonical = await realpath(current);
    } catch (error) {
      throw filesystemError(
        "THEME_PACK_ASSET_INVALID",
        "Theme Pack 资产不存在或无法访问。",
        { path: current, cause: error?.code ?? error?.message },
      );
    }
    if (details.isSymbolicLink() || pathKey(canonical) !== pathKey(current)) {
      throw filesystemError(
        "THEME_PACK_ASSET_REPARSE",
        "Theme Pack 资产路径不得经过 symlink、junction 或 reparse point。",
        { path: current, canonical },
      );
    }
    if ((!final && !details.isDirectory()) || (final && !details.isFile())) {
      throw filesystemError(
        "THEME_PACK_ASSET_INVALID",
        "Theme Pack 最终资产必须是普通文件，父级必须是普通目录。",
        { path: current },
      );
    }
    if (isOutside(canonicalPackRoot, canonical)) {
      throw filesystemError(
        "THEME_PACK_ASSET_OUTSIDE_ROOT",
        "Theme Pack 资产的真实路径必须严格位于真实包目录内。",
        { packRoot: canonicalPackRoot, path: canonical },
      );
    }
  }
  return filename;
}

async function resolveThemeEntry(query) {
  const registry = await loadThemeRegistry();
  const wanted = normalize(query);
  const entry = registry.themes.find((theme) =>
    [theme.id, theme.displayName, ...theme.aliases].some((alias) => normalize(alias) === wanted),
  );
  if (!entry) {
    throw new ThemeSkillError("THEME_PACK_NOT_FOUND", `Local theme pack not found: ${query}`, {
      available: registry.themes.map((theme) => theme.id),
    });
  }
  const packRoot = resolve(ROOT, entry.directory);
  const relativePack = relative(PRESET_ROOT, packRoot);
  if (
    relativePack === "" || relativePack === ".." ||
    relativePack.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`) ||
    isAbsolute(relativePack)
  ) {
    throw new ThemeSkillError(
      "THEME_PACK_DIRECTORY_OUTSIDE_ROOT",
      "Theme Registry 目录必须严格位于受信任 presets 根目录内。",
      { directory: entry.directory },
    );
  }
  return { entry, packRoot };
}

export async function loadThemeRegistry() {
  const value = JSON.parse(await readFile(REGISTRY, "utf8"));
  if (value?.schemaVersion !== 1 || !Array.isArray(value.themes) || value.themes.length !== 10) {
    throw new ThemeSkillError("THEME_REGISTRY_INVALID", "Theme Registry must contain ten schemaVersion 1 themes.");
  }
  return value;
}

export async function listThemePacks() {
  const registry = await loadThemeRegistry();
  return registry.themes.map((theme) => theme.id).sort();
}

export async function loadThemePack(query) {
  const { packRoot } = await resolveThemeEntry(query);
  return readThemePack(packRoot);
}

async function readThemePack(packRoot) {
  const filename = await resolveTrustedThemeAsset(packRoot, "theme.json");
  return assertContract("theme-brief", JSON.parse(await readFile(filename, "utf8")));
}

export async function resolveThemePackAssets(query) {
  const { packRoot } = await resolveThemeEntry(query);
  const theme = await readThemePack(packRoot);
  const [hero, texture, preview] = await Promise.all([
    theme.assets.hero ? resolveTrustedThemeAsset(packRoot, theme.assets.hero) : null,
    theme.assets.texture ? resolveTrustedThemeAsset(packRoot, theme.assets.texture) : null,
    theme.assets.preview ? resolveTrustedThemeAsset(packRoot, theme.assets.preview) : null,
  ]);
  return {
    root: packRoot,
    hero,
    texture,
    preview,
  };
}
