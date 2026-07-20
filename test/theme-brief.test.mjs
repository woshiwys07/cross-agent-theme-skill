import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

import { validateContract } from "../src/contracts.mjs";
import { listThemePacks } from "../src/theme-library.mjs";

import {
  createThemeBrief,
  extractPalette,
  listPresets,
  loadPreset,
} from "../src/theme-brief.mjs";

function contrastRatio(foreground, background) {
  const luminance = (hex) => {
    const channels = hex.match(/[0-9a-f]{2}/gi).map((value) => Number.parseInt(value, 16) / 255);
    const linear = channels.map((value) =>
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  };
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

test("lists the ten canonical presets in stable order", async () => {
  assert.deepEqual(await listPresets(), [
    "amber-study",
    "celadon-coast",
    "cloud-paper",
    "deep-sea-glow",
    "forest-tea",
    "midnight-neon",
    "moon-ink",
    "nebula-aurora",
    "obsidian-gold",
    "sakura-glass",
  ]);
});

test("maps a Chinese style description to the sakura preset", async () => {
  const brief = await createThemeBrief({ description: "柔和的樱花粉主题" });

  assert.equal(brief.id, "sakura");
  assert.equal(brief.source.type, "description");
  assert.match(brief.colors.accent, /^#[0-9A-F]{6}$/i);
});

test("keeps legacy flat presets loadable by explicit id", async () => {
  const legacy = await loadPreset("sakura");

  assert.equal(legacy.id, "sakura");
  assert.equal(legacy.displayName, "\u6a31\u82b1");
});

test("loads the aurora preset", async () => {
  const preset = await loadPreset("aurora");

  assert.equal(preset.mode, "light");
  assert.equal(preset.colors.accent, "#147A5C");
});

test("keeps aurora functional surfaces readable", async () => {
  const preset = await loadPreset("aurora");

  assert.equal(preset.mode, "light");
  assert.ok(contrastRatio(preset.colors.text, preset.colors.background) >= 4.5);
  assert.ok(contrastRatio(preset.colors.text, preset.colors.sidebar) >= 4.5);
  assert.ok(contrastRatio(preset.colors.muted, preset.colors.surface) >= 4.5);
  assert.ok(contrastRatio(preset.colors.accent, preset.colors.surface) >= 3);
});

test("keeps sakura reading and interaction colors commercially readable", async () => {
  const preset = await loadPreset("sakura");
  const inputText = preset.colors.text;
  const codeText = preset.colors.text;
  const focusRing = preset.colors.accent;

  assert.equal(preset.mode, "light");
  assert.ok(contrastRatio(preset.colors.text, preset.colors.background) >= 4.5);
  assert.ok(contrastRatio(preset.colors.text, preset.colors.sidebar) >= 4.5);
  assert.ok(contrastRatio(preset.colors.muted, preset.colors.surface) >= 4.5);
  assert.ok(contrastRatio(preset.colors.accent, preset.colors.surface) >= 4.5);
  assert.ok(contrastRatio(preset.colors.text, preset.colors.accentSoft) >= 4.5);
  assert.ok(contrastRatio(inputText, preset.colors.surface) >= 4.5);
  assert.ok(contrastRatio(codeText, preset.colors.surface) >= 4.5);
  assert.ok(contrastRatio(focusRing, preset.colors.surface) >= 3);
});

test("uses pixels from a reference image", async () => {
  const image = join(tmpdir(), `theme-${randomUUID()}.png`);
  try {
    await sharp({
      create: {
        width: 8,
        height: 8,
        channels: 3,
        background: "#E56B9F",
      },
    })
      .png()
      .toFile(image);

    const palette = await extractPalette(image);
    const brief = await createThemeBrief({ imagePath: image, description: "soft" });

    assert.ok(palette.length >= 1);
    assert.equal(brief.source.type, "image");
    assert.ok(brief.source.palette.length >= 1);
    assert.match(brief.colors.accent, /^#[0-9A-F]{6}$/i);
  } finally {
    await rm(image, { force: true });
  }
});

test("clears its owned palette copy after successful decoding without clearing caller bytes", async () => {
  const callerBytes = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "#E56B9F" },
  }).png().toBuffer();
  const expectedCallerBytes = Buffer.from(callerBytes);
  let ownedBytes = null;

  const brief = await createThemeBrief({
    imagePath: "source-description-only.png",
    imageBytes: callerBytes,
  }, {
    onOwnedPaletteBytes: (bytes) => { ownedBytes = bytes; },
  });

  assert.equal(brief.source.imagePath, "source-description-only.png");
  assert.deepEqual(callerBytes, expectedCallerBytes);
  assert.ok(ownedBytes);
  assert.notStrictEqual(ownedBytes, callerBytes);
  assert.equal(ownedBytes.every((value) => value === 0), true);
});

test("clears its owned palette copy when image decoding fails", async () => {
  const callerBytes = Buffer.from("not a valid image");
  const expectedCallerBytes = Buffer.from(callerBytes);
  let ownedBytes = null;

  await assert.rejects(createThemeBrief({
    imagePath: "invalid-source.png",
    imageBytes: callerBytes,
  }, {
    onOwnedPaletteBytes: (bytes) => { ownedBytes = bytes; },
  }), { code: "IMAGE_READ_FAILED" });

  assert.deepEqual(callerBytes, expectedCallerBytes);
  assert.ok(ownedBytes);
  assert.notStrictEqual(ownedBytes, callerBytes);
  assert.equal(ownedBytes.every((value) => value === 0), true);
});

test("does not pretend to understand an unknown style description", async () => {
  await assert.rejects(createThemeBrief({ description: "完全没有预设关键词" }), {
    code: "THEME_DESCRIPTION_UNRESOLVED",
  });
});

test("normalizes preset description and image sources into complete ThemeBrief contracts", async () => {
  const image = join(tmpdir(), `complete-theme-${randomUUID()}.png`);
  try {
    await sharp({
      create: { width: 8, height: 8, channels: 3, background: "#E56B9F" },
    }).png().toFile(image);
    const values = [
      await createThemeBrief({ preset: "sakura-glass" }),
      await createThemeBrief({ description: "\u6211\u60f3\u8981\u4e91\u5c9a\u7eb8\u5883" }),
      await createThemeBrief({ imagePath: image, description: "\u53c2\u8003\u56fe\u4e3b\u9898" }),
    ];
    for (const value of values) assert.equal(validateContract("theme-brief", value).valid, true);
    assert.equal(values[0].assets.preview, "preview.webp");
    assert.equal(values[0].contrast.text, 14.01);
    assert.equal(values[2].source.regenerationRequired, true);
    assert.equal(values[2].license.redistribution, false);
  } finally {
    await rm(image, { force: true });
  }
});

test("derives contract-valid accessible colors from every canonical hero reference", async () => {
  for (const id of await listThemePacks()) {
    const imagePath = fileURLToPath(new URL(`../assets/presets/${id}/hero.png`, import.meta.url));
    const brief = await createThemeBrief({ imagePath, description: `${id} reference` });
    assert.equal(validateContract("theme-brief", brief).valid, true, id);
    assert.ok(contrastRatio(brief.colors.text, brief.colors.surface) >= 4.5, `${id} text`);
    assert.ok(contrastRatio(brief.colors.muted, brief.colors.surface) >= 4.5, `${id} muted`);
    assert.ok(contrastRatio(brief.colors.accent, brief.colors.surface) >= 3, `${id} control`);
    assert.ok(brief.contrast.control >= 3, `${id} control record`);
    assert.ok(brief.contrast.focus >= 3, `${id} focus record`);
  }
});
