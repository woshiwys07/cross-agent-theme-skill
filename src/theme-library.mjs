import { readFile } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { assertContract } from "./contracts.mjs";
import { ThemeSkillError } from "./errors.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const REGISTRY = new URL("../registry/themes.json", import.meta.url);
const PRESET_ROOT = resolve(ROOT, "assets", "presets");

const normalize = (value) => String(value).trim().toLocaleLowerCase();

function isOutside(root, filename) {
  const path = relative(root, filename);
  return path === "" || path === ".." || path.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`) || isAbsolute(path);
}

export function resolveTrustedThemeAsset(packRoot, assetPath) {
  if (typeof assetPath !== "string" || assetPath.trim().length === 0 || isAbsolute(assetPath)) {
    throw new ThemeSkillError(
      "THEME_PACK_ASSET_OUTSIDE_ROOT",
      "Theme Pack 资产必须是包目录内的非空相对路径。",
      { packRoot, assetPath },
    );
  }
  const trustedRoot = resolve(packRoot);
  const filename = resolve(trustedRoot, assetPath);
  if (isOutside(trustedRoot, filename)) {
    throw new ThemeSkillError(
      "THEME_PACK_ASSET_OUTSIDE_ROOT",
      "Theme Pack 资产路径越过受信任包目录。",
      { packRoot: trustedRoot, assetPath },
    );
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
  const filename = resolveTrustedThemeAsset(packRoot, "theme.json");
  return assertContract("theme-brief", JSON.parse(await readFile(filename, "utf8")));
}

export async function resolveThemePackAssets(query) {
  const { packRoot } = await resolveThemeEntry(query);
  const theme = await loadThemePack(query);
  return {
    root: packRoot,
    hero: theme.assets.hero ? resolveTrustedThemeAsset(packRoot, theme.assets.hero) : null,
    texture: theme.assets.texture ? resolveTrustedThemeAsset(packRoot, theme.assets.texture) : null,
    preview: theme.assets.preview ? resolveTrustedThemeAsset(packRoot, theme.assets.preview) : null,
  };
}
