#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

import { listThemePacks } from "../src/theme-library.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const [flag, generatedAt] = process.argv.slice(2);
if (flag !== "--generated-at" || !/^\d{4}-\d{2}-\d{2}$/.test(generatedAt ?? "")) {
  throw new Error("Usage: node scripts/build-theme-assets.mjs --generated-at YYYY-MM-DD");
}

async function sha256(filename) {
  return createHash("sha256").update(await readFile(filename)).digest("hex");
}

const panelOverlay = Buffer.from(`
<svg width="1600" height="1000" xmlns="http://www.w3.org/2000/svg">
  <rect x="42" y="42" width="300" height="916" rx="28" fill="rgba(255,255,255,0.38)" stroke="rgba(255,255,255,0.45)"/>
  <rect x="382" y="90" width="1138" height="730" rx="32" fill="rgba(255,255,255,0.30)" stroke="rgba(255,255,255,0.40)"/>
  <rect x="482" y="850" width="938" height="92" rx="30" fill="rgba(255,255,255,0.46)" stroke="rgba(255,255,255,0.55)"/>
</svg>`);

for (const id of await listThemePacks()) {
  const themeDirectory = join(root, "assets", "presets", id);
  const heroPath = join(themeDirectory, "hero.png");
  const promptPath = join(root, "assets", "prompts", `${id}-hero.md`);
  const metadata = await sharp(heroPath).metadata();
  const ratio = metadata.width / metadata.height;
  if (!metadata.width || !metadata.height || ratio < 1.6 || ratio > 2) {
    throw new Error(`${id} hero must be a 16:9-class landscape image.`);
  }
  await sharp(heroPath)
    .resize(512, 512, { fit: "cover" })
    .blur(24)
    .modulate({ saturation: 0.35, brightness: 0.9 })
    .png()
    .toFile(join(themeDirectory, "texture.png"));
  await sharp(heroPath)
    .resize(1600, 1000, { fit: "cover" })
    .composite([{ input: panelOverlay, blend: "over" }])
    .webp({ quality: 88 })
    .toFile(join(themeDirectory, "preview.webp"));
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
