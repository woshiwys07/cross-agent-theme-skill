import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";

import {
  listThemePacks,
  loadThemePack,
  resolveTrustedThemeAsset,
} from "../src/theme-library.mjs";

const ids = [
  "amber-study", "celadon-coast", "cloud-paper", "deep-sea-glow", "forest-tea",
  "midnight-neon", "moon-ink", "nebula-aurora", "obsidian-gold", "sakura-glass",
];

function contrastRatio(foreground, background) {
  const luminance = (hex) => {
    const channels = hex.match(/[0-9a-f]{2}/gi)
      .map((value) => Number.parseInt(value, 16) / 255)
      .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

test("lists exactly ten canonical theme packs", async () => {
  assert.deepEqual(await listThemePacks(), ids);
});

test("keeps canonical registry names aligned with every theme pack", async () => {
  const canonicalNames = {
    "sakura-glass": "樱花玻璃",
    "cloud-paper": "云岚纸境",
    "amber-study": "琥珀书房",
    "celadon-coast": "青瓷海岸",
    "forest-tea": "森系茶园",
    "midnight-neon": "午夜霓虹",
    "moon-ink": "月下墨境",
    "nebula-aurora": "星云极光",
    "obsidian-gold": "黑曜鎏金",
    "deep-sea-glow": "深海微光",
  };
  const registry = JSON.parse(await readFile(new URL("../registry/themes.json", import.meta.url), "utf8"));

  for (const entry of registry.themes) {
    const theme = JSON.parse(await readFile(new URL(`../${entry.directory}/theme.json`, import.meta.url), "utf8"));
    assert.equal(entry.displayName, canonicalNames[entry.id], entry.id);
    assert.equal(theme.id, entry.id, entry.id);
    assert.equal(theme.displayName, entry.displayName, entry.id);
  }
});

test("resolves Chinese names and validates ThemeBrief", async () => {
  const theme = await loadThemePack("\u6a31\u82b1\u73bb\u7483");

  assert.equal(theme.id, "sakura-glass");
  assert.equal(theme.license.spdx, "CC0-1.0");
  assert.equal(theme.assets.hero, "hero.png");
});

test("does not resolve hidden legacy ids as canonical packs", async () => {
  await assert.rejects(() => loadThemePack("sakura"), (error) => error.code === "THEME_PACK_NOT_FOUND");
});

test("rejects canonical asset paths that escape their trusted pack root", () => {
  const root = resolve("assets", "presets", "sakura-glass");
  assert.throws(
    () => resolveTrustedThemeAsset(root, "../cloud-paper/hero.png"),
    (error) => error?.code === "THEME_PACK_ASSET_OUTSIDE_ROOT",
  );
  assert.throws(
    () => resolveTrustedThemeAsset(root, root),
    (error) => error?.code === "THEME_PACK_ASSET_OUTSIDE_ROOT",
  );
});

test("ships five light and five dark accessible theme briefs", async () => {
  const themes = await Promise.all((await listThemePacks()).map(loadThemePack));
  assert.equal(themes.filter((theme) => theme.mode === "light").length, 5);
  assert.equal(themes.filter((theme) => theme.mode === "dark").length, 5);
  for (const theme of themes) {
    assert.ok(contrastRatio(theme.colors.text, theme.colors.surface) >= 4.5, theme.id);
    assert.ok(contrastRatio(theme.colors.muted, theme.colors.surface) >= 4.5, theme.id);
    assert.ok(contrastRatio(theme.colors.accent, theme.colors.surface) >= 3, theme.id);
    assert.equal(theme.license.spdx, "CC0-1.0");
  }
});
