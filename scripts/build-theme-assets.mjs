#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

import { listThemePacks } from "../src/theme-library.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

async function sha256(filename) {
  return createHash("sha256").update(await readFile(filename)).digest("hex");
}

const panelOverlay = Buffer.from(`
<svg width="1600" height="1000" xmlns="http://www.w3.org/2000/svg">
  <rect x="42" y="42" width="300" height="916" rx="28" fill="rgba(255,255,255,0.38)" stroke="rgba(255,255,255,0.45)"/>
  <rect x="382" y="90" width="1138" height="730" rx="32" fill="rgba(255,255,255,0.30)" stroke="rgba(255,255,255,0.40)"/>
  <rect x="482" y="850" width="938" height="92" rx="30" fill="rgba(255,255,255,0.46)" stroke="rgba(255,255,255,0.55)"/>
</svg>`);

export async function deriveThemeAssets(heroInput) {
  const texture = await sharp(heroInput)
    .resize(512, 512, { fit: "cover" })
    .blur(24)
    .modulate({ saturation: 0.35, brightness: 0.9 })
    .png()
    .toBuffer();
  const preview = await sharp(heroInput)
    .resize(1600, 1000, { fit: "cover" })
    .composite([{ input: panelOverlay, blend: "over" }])
    .webp({ quality: 88 })
    .toBuffer();
  return { texture, preview };
}

export async function buildThemeAssets({ generatedAt, rootDirectory = root }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(generatedAt ?? "")) {
    throw new Error("generatedAt must use YYYY-MM-DD.");
  }
  for (const id of await listThemePacks()) {
    const themeDirectory = join(rootDirectory, "assets", "presets", id);
    const heroPath = join(themeDirectory, "hero.png");
    const promptPath = join(rootDirectory, "assets", "prompts", `${id}-hero.md`);
    const hero = await readFile(heroPath);
    const metadata = await sharp(hero).metadata();
    const ratio = metadata.width / metadata.height;
    if (!metadata.width || !metadata.height || ratio < 1.6 || ratio > 2) {
      throw new Error(`${id} hero must be a 16:9-class landscape image.`);
    }
    const { texture, preview } = await deriveThemeAssets(hero);
    await writeFile(join(themeDirectory, "texture.png"), texture);
    await writeFile(join(themeDirectory, "preview.webp"), preview);
    const license = {
      schemaVersion: 1,
      spdx: "CC0-1.0",
      name: "CC0 1.0 Universal",
      scope: ["hero.png", "texture.png", "preview.webp"],
      generatedWith: "GPT Image 2",
      generatedAt,
      sourceType: "ai-generated",
      sourceImages: [],
      redistribution: "permitted",
      attributionRequired: false,
      promptFile: `../../prompts/${id}-hero.md`,
      promptSha256: await sha256(promptPath),
      assets: Object.fromEntries(await Promise.all(
        ["hero.png", "texture.png", "preview.webp"].map(async (filename) => [
          filename, { sha256: await sha256(join(themeDirectory, filename)) },
        ]),
      )),
    };
    await writeFile(
      join(themeDirectory, "license.json"),
      `${JSON.stringify(license, null, 2)}\n`,
      "utf8",
    );
    process.stdout.write(`built ${id}\n`);
  }
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
if (invokedPath.toLowerCase() === resolve(fileURLToPath(import.meta.url)).toLowerCase()) {
  const [flag, generatedAt] = process.argv.slice(2);
  if (flag !== "--generated-at") {
    throw new Error("Usage: node scripts/build-theme-assets.mjs --generated-at YYYY-MM-DD");
  }
  await buildThemeAssets({ generatedAt });
}
