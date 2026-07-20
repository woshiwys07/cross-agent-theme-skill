import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

import { MAX_THEME_ASSET_BYTES } from "./bounded-file.mjs";
import { ThemeSkillError } from "./errors.mjs";
import { listThemePacks, loadThemePack } from "./theme-library.mjs";

const PRESET_DIRECTORY = new URL("../assets/presets/", import.meta.url);
const COLOR_KEYS = [
  "background",
  "surface",
  "surfaceStrong",
  "sidebar",
  "text",
  "muted",
  "accent",
  "accentSoft",
  "border",
  "shadow",
];

const DEFAULT_APPEARANCE = Object.freeze({
  fontFamily: "system-ui",
  radius: 16,
  surfaceOpacity: 0.86,
  blur: 18,
  motion: "reduced-safe",
});

function contrastRatio(foreground, background) {
  const luminance = (hex) => {
    const channels = hex.match(/[0-9a-f]{2}/gi)
      .map((value) => Number.parseInt(value, 16) / 255)
      .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const first = luminance(foreground);
  const second = luminance(background);
  return Number(((Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)).toFixed(2));
}

function accessibleColor(candidate, surface, minimum) {
  if (contrastRatio(candidate, surface) >= minimum) return candidate;
  const fallback = ["#000000", "#FFFFFF"]
    .map((color) => ({ color, ratio: contrastRatio(color, surface) }))
    .sort((left, right) => right.ratio - left.ratio)[0];
  if (fallback.ratio < minimum) {
    throw new ThemeSkillError(
      "THEME_CONTRAST_UNSAFE",
      `无法为 ${surface} 生成至少 ${minimum}:1 的安全颜色。`,
    );
  }
  return fallback.color;
}

function makeImageColorsAccessible(value) {
  const colors = { ...value.colors };
  colors.text = accessibleColor(colors.text, colors.surface, 4.5);
  colors.muted = accessibleColor(colors.muted, colors.surface, 4.5);
  colors.accent = accessibleColor(colors.accent, colors.surface, 3);
  return { ...value, colors };
}

function assertBriefContrast(brief) {
  const checks = [
    ["text", brief.colors.text, 4.5],
    ["muted", brief.colors.muted, 4.5],
    ["control", brief.colors.accent, 3],
    ["focus", brief.colors.accent, 3],
  ];
  for (const [name, color, minimum] of checks) {
    if (contrastRatio(color, brief.colors.surface) < minimum) {
      throw new ThemeSkillError(
        "THEME_CONTRAST_UNSAFE",
        `${name} 与 surface 的对比度低于 ${minimum}:1。`,
        { name, color, surface: brief.colors.surface, minimum },
      );
    }
  }
  return brief;
}

function completeBrief(value) {
  const control = contrastRatio(value.colors.accent, value.colors.surface);
  return {
    schemaVersion: 1,
    id: value.id,
    displayName: value.displayName,
    description: value.description ?? "",
    version: value.version ?? "1.0.0",
    mode: value.mode,
    keywords: value.keywords ?? [],
    colors: { ...value.colors },
    appearance: value.appearance ?? { ...DEFAULT_APPEARANCE },
    assets: value.assets ?? { hero: null, texture: null, preview: null },
    contrast: value.contrast ?? {
      text: contrastRatio(value.colors.text, value.colors.surface),
      muted: contrastRatio(value.colors.muted, value.colors.surface),
      control,
      focus: control,
    },
    source: value.source,
    license: value.license ?? { spdx: "NOASSERTION", redistribution: false },
  };
}

function toHex(value) {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, "0")
    .toUpperCase();
}

function rgbToHex(red, green, blue) {
  return `#${toHex(red)}${toHex(green)}${toHex(blue)}`;
}

function hexToRgb(hex) {
  const value = hex.replace("#", "").slice(0, 6);
  return [0, 2, 4].map((offset) => Number.parseInt(value.slice(offset, offset + 2), 16));
}

function relativeLuminance(hex) {
  const channels = hexToRgb(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.04045
      ? value / 12.92
      : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function saturation(hex) {
  const channels = hexToRgb(hex).map((channel) => channel / 255);
  return Math.max(...channels) - Math.min(...channels);
}

function mix(hex, target, amount) {
  const source = hexToRgb(hex);
  const destination = hexToRgb(target);
  return rgbToHex(
    source[0] + (destination[0] - source[0]) * amount,
    source[1] + (destination[1] - source[1]) * amount,
    source[2] + (destination[2] - source[2]) * amount,
  );
}

function validatePreset(preset, filename) {
  const hasColors = COLOR_KEYS.every((key) => typeof preset?.colors?.[key] === "string");
  if (
    preset?.schemaVersion !== 1 ||
    typeof preset.id !== "string" ||
    typeof preset.displayName !== "string" ||
    !["light", "dark"].includes(preset.mode) ||
    !Array.isArray(preset.keywords) ||
    !hasColors
  ) {
    throw new ThemeSkillError("PRESET_INVALID", `内置主题格式无效：${filename}`);
  }
  return preset;
}

async function listLegacyPresets() {
  const entries = await readdir(PRESET_DIRECTORY);
  return entries
    .filter((entry) => entry.endsWith(".json"))
    .map((entry) => entry.slice(0, -5))
    .sort();
}

async function loadLegacyPreset(id) {
  const available = await listLegacyPresets();
  if (!available.includes(id)) {
    throw new ThemeSkillError("PRESET_NOT_FOUND", `没有名为“${id}”的内置主题。`, {
      available,
    });
  }
  const filename = new URL(`${id}.json`, PRESET_DIRECTORY);
  const preset = JSON.parse(await readFile(filename, "utf8"));
  return validatePreset(preset, fileURLToPath(filename));
}

export async function listPresets() {
  return listThemePacks();
}

export async function loadPreset(id) {
  try {
    return await loadThemePack(id);
  } catch (error) {
    if (error.code !== "THEME_PACK_NOT_FOUND") throw error;
    return loadLegacyPreset(id);
  }
}

async function extractPaletteInput(input, imagePath) {
  let image;
  try {
    image = await sharp(input)
      .resize(48, 48, { fit: "inside", withoutEnlargement: true })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
  } catch (error) {
    throw new ThemeSkillError("IMAGE_READ_FAILED", "无法读取参考图片。", {
      imagePath,
      cause: error.message,
    });
  }

  const buckets = new Map();
  const channels = image.info.channels;
  for (let offset = 0; offset < image.data.length; offset += channels) {
    const red = image.data[offset] >> 4;
    const green = image.data[offset + 1] >> 4;
    const blue = image.data[offset + 2] >> 4;
    const key = `${red},${green},${blue}`;
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }

  return [...buckets.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, 6)
    .map(([key]) => {
      const [red, green, blue] = key.split(",").map(Number);
      return rgbToHex(red * 16 + 8, green * 16 + 8, blue * 16 + 8);
    });
}

async function presetFromDescription(description) {
  const normalized = description.toLocaleLowerCase();
  for (const id of await listPresets()) {
    const preset = await loadPreset(id);
    if (preset.keywords.some((keyword) => normalized.includes(keyword.toLocaleLowerCase()))) {
      return preset;
    }
  }
  for (const id of await listLegacyPresets()) {
    const preset = await loadLegacyPreset(id);
    if (preset.keywords.some((keyword) => normalized.includes(keyword.toLocaleLowerCase()))) {
      return preset;
    }
  }
  return null;
}

export async function extractPalette(imagePath) {
  return extractPaletteInput(imagePath, imagePath);
}

function imageColors(palette) {
  const dominant = palette[0];
  const accent = [...palette]
    .filter((color) => {
      const luminance = relativeLuminance(color);
      return luminance > 0.04 && luminance < 0.9;
    })
    .sort((left, right) => saturation(right) - saturation(left))[0] ?? dominant;
  const dark = relativeLuminance(dominant) < 0.35;
  const target = dark ? "#000000" : "#FFFFFF";
  return {
    mode: dark ? "dark" : "light",
    colors: {
      background: mix(dominant, target, 0.62),
      surface: mix(dominant, target, 0.72),
      surfaceStrong: mix(dominant, target, 0.82),
      sidebar: mix(dominant, target, 0.68),
      text: dark ? "#F7FAFC" : "#241B20",
      muted: dark ? "#B4C0C8" : "#705F68",
      accent,
      accentSoft: mix(accent, target, 0.7),
      border: mix(accent, target, 0.45),
      shadow: dark ? "#00000070" : "#38222D24",
    },
  };
}

export async function createThemeBrief(
  { preset, description, imagePath, imageBytes } = {},
  { onOwnedPaletteBytes = null } = {},
) {
  if (imagePath) {
    let paletteInput = imagePath;
    let ownedPaletteBytes = null;
    if (imageBytes !== undefined) {
      if (!(imageBytes instanceof Uint8Array) || imageBytes.byteLength <= 0 ||
        imageBytes.byteLength > MAX_THEME_ASSET_BYTES) {
        throw new ThemeSkillError(
          "IMAGE_READ_FAILED",
          "内部 reference snapshot bytes 无效。",
          { imagePath, size: imageBytes?.byteLength ?? null },
        );
      }
      ownedPaletteBytes = Buffer.from(imageBytes);
      paletteInput = ownedPaletteBytes;
    }
    let palette;
    try {
      if (ownedPaletteBytes) onOwnedPaletteBytes?.(ownedPaletteBytes);
      palette = await extractPaletteInput(paletteInput, imagePath);
    } finally {
      ownedPaletteBytes?.fill(0);
    }
    const derived = makeImageColorsAccessible(imageColors(palette));
    return assertBriefContrast(completeBrief({
      id: `image-${palette[0].slice(1).toLocaleLowerCase()}`,
      displayName: description?.trim() || "参考图主题",
      description: description?.trim() || "从本地参考图提取的配色",
      ...derived,
      source: { type: "image", imagePath, palette, regenerationRequired: true },
      license: { spdx: "NOASSERTION", redistribution: false },
      assets: { hero: null, texture: null, preview: null },
    }));
  }

  const selected = preset
    ? await loadPreset(preset)
    : description
      ? await presetFromDescription(description)
      : null;

  if (!selected) {
    throw new ThemeSkillError(
      "THEME_DESCRIPTION_UNRESOLVED",
      "描述没有匹配任何内置主题；请指定预设、颜色或参考图片。",
    );
  }

  return assertBriefContrast(completeBrief({
    ...selected,
    id: selected.id,
    displayName: selected.displayName,
    description: description?.trim() || `${selected.displayName}内置主题`,
    mode: selected.mode,
    colors: { ...selected.colors },
    source: { type: preset ? "preset" : "description", preset: selected.id },
  }));
}
