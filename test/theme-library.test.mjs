import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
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

test("rejects canonical asset paths that escape their trusted pack root", async () => {
  const root = resolve("assets", "presets", "sakura-glass");
  await assert.rejects(
    async () => resolveTrustedThemeAsset(root, "../cloud-paper/hero.png"),
    (error) => error?.code === "THEME_PACK_ASSET_OUTSIDE_ROOT",
  );
  await assert.rejects(
    async () => resolveTrustedThemeAsset(root, root),
    (error) => error?.code === "THEME_PACK_ASSET_OUTSIDE_ROOT",
  );
});

test("resolves a real canonical pack asset only after filesystem validation", async () => {
  const packRoot = resolve("assets", "presets", "sakura-glass");
  assert.equal(
    await resolveTrustedThemeAsset(packRoot, "hero.png"),
    resolve(packRoot, "hero.png"),
  );
});

test("rejects a junction inside a pack that redirects to an external secret", async (context) => {
  const packRoot = await mkdtemp(join(resolve("assets", "presets"), ".theme-pack-test-"));
  const outside = await mkdtemp(join(tmpdir(), "theme-pack-outside-"));
  try {
    const redirected = join(packRoot, "redirected");
    const secret = join(outside, "secret.png");
    await writeFile(secret, "external secret");
    try {
      await symlink(outside, redirected, process.platform === "win32" ? "junction" : "dir");
    } catch (error) {
      if (["EPERM", "EACCES", "ENOSYS"].includes(error?.code)) {
        context.skip(`junction unavailable: ${error.code}`);
        return;
      }
      throw error;
    }
    await assert.rejects(
      async () => resolveTrustedThemeAsset(packRoot, "redirected/secret.png"),
      (error) => error?.code === "THEME_PACK_ASSET_REPARSE",
    );
    assert.equal(await readFile(secret, "utf8"), "external secret");
  } finally {
    await rm(packRoot, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("rejects a pack root that is itself a junction or symlink", async (context) => {
  const holder = await mkdtemp(join(resolve("assets", "presets"), ".theme-pack-test-"));
  const outsidePack = await mkdtemp(join(tmpdir(), "theme-pack-outside-"));
  try {
    const packRoot = join(holder, "pack");
    await writeFile(join(outsidePack, "hero.png"), "external secret");
    try {
      await symlink(outsidePack, packRoot, process.platform === "win32" ? "junction" : "dir");
    } catch (error) {
      if (["EPERM", "EACCES", "ENOSYS"].includes(error?.code)) {
        context.skip(`pack reparse unavailable: ${error.code}`);
        return;
      }
      throw error;
    }
    await assert.rejects(
      async () => resolveTrustedThemeAsset(packRoot, "hero.png"),
      (error) => error?.code === "THEME_PACK_DIRECTORY_INVALID",
    );
  } finally {
    await rm(holder, { recursive: true, force: true });
    await rm(outsidePack, { recursive: true, force: true });
  }
});

test("rejects a final symlink that targets an external file when supported", async (context) => {
  const packRoot = await mkdtemp(join(resolve("assets", "presets"), ".theme-pack-test-"));
  const outside = await mkdtemp(join(tmpdir(), "theme-pack-outside-"));
  try {
    const secret = join(outside, "secret.png");
    const linked = join(packRoot, "hero.png");
    await writeFile(secret, "external secret");
    try {
      await symlink(secret, linked, "file");
    } catch (error) {
      if (["EPERM", "EACCES", "ENOSYS"].includes(error?.code)) {
        context.skip(`symlink unavailable: ${error.code}`);
        return;
      }
      throw error;
    }
    await assert.rejects(
      async () => resolveTrustedThemeAsset(packRoot, "hero.png"),
      (error) => error?.code === "THEME_PACK_ASSET_REPARSE",
    );
    assert.equal(await readFile(secret, "utf8"), "external secret");
  } finally {
    await rm(packRoot, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("rejects a missing final asset and a directory with stable errors", async () => {
  const packRoot = await mkdtemp(join(resolve("assets", "presets"), ".theme-pack-test-"));
  try {
    await mkdir(join(packRoot, "directory.png"));
    for (const asset of ["missing.png", "directory.png"]) {
      await assert.rejects(
        async () => resolveTrustedThemeAsset(packRoot, asset),
        (error) => error?.code === "THEME_PACK_ASSET_INVALID",
      );
    }
  } finally {
    await rm(packRoot, { recursive: true, force: true });
  }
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
