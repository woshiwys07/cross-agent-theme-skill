import assert from "node:assert/strict";
import test from "node:test";

import { listThemePacks, loadThemePack } from "../src/theme-library.mjs";

const ids = [
  "amber-study", "celadon-coast", "cloud-paper", "deep-sea-glow", "forest-tea",
  "midnight-neon", "moon-ink", "nebula-aurora", "obsidian-gold", "sakura-glass",
];

test("lists exactly ten canonical theme packs", async () => {
  assert.deepEqual(await listThemePacks(), ids);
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
