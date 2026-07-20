import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

import { listThemePacks } from "../src/theme-library.mjs";
import { deriveThemeAssets } from "../scripts/build-theme-assets.mjs";

const sha256 = (value) => createHash("sha256").update(value).digest("hex");

test("ships complete CC0 assets for every canonical theme", async () => {
  for (const id of await listThemePacks()) {
    const root = new URL(`../assets/presets/${id}/`, import.meta.url);
    const license = JSON.parse(await readFile(new URL("license.json", root), "utf8"));
    assert.equal(license.spdx, "CC0-1.0");
    assert.equal(license.attributionRequired, false);
    assert.match(license.promptSha256, /^[0-9a-f]{64}$/);
    const prompt = await readFile(new URL(`../assets/prompts/${id}-hero.md`, import.meta.url));
    assert.equal(license.promptSha256, sha256(prompt), `${id} prompt`);
    const hero = await readFile(new URL("hero.png", root));
    const derived = await deriveThemeAssets(hero);
    for (const filename of ["hero.png", "texture.png", "preview.webp"]) {
      assert.match(license.assets[filename].sha256, /^[0-9a-f]{64}$/);
      const content = await readFile(new URL(filename, root));
      assert.equal(license.assets[filename].sha256, sha256(content), `${id} ${filename}`);
      const metadata = await sharp(fileURLToPath(new URL(filename, root))).metadata();
      assert.ok(metadata.width > 0 && metadata.height > 0);
    }
    assert.deepEqual(await readFile(new URL("texture.png", root)), derived.texture, `${id} texture`);
    assert.deepEqual(await readFile(new URL("preview.webp", root)), derived.preview, `${id} preview`);
  }
});
