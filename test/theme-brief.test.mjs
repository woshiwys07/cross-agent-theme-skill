import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import test from "node:test";

import sharp from "sharp";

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

test("does not pretend to understand an unknown style description", async () => {
  await assert.rejects(createThemeBrief({ description: "完全没有预设关键词" }), {
    code: "THEME_DESCRIPTION_UNRESOLVED",
  });
});
