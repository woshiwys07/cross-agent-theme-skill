import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { assertContract } from "./contracts.mjs";
import { ThemeSkillError } from "./errors.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const REGISTRY = new URL("../registry/themes.json", import.meta.url);

const normalize = (value) => String(value).trim().toLocaleLowerCase();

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
  const filename = resolve(ROOT, entry.directory, "theme.json");
  return assertContract("theme-brief", JSON.parse(await readFile(filename, "utf8")));
}
