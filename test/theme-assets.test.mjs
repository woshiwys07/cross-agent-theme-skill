import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

import { listThemePacks } from "../src/theme-library.mjs";

test("ships complete CC0 assets for every canonical theme", async () => {
  for (const id of await listThemePacks()) {
    const root = new URL(`../assets/presets/${id}/`, import.meta.url);
    const license = JSON.parse(await readFile(new URL("license.json", root), "utf8"));
    assert.equal(license.spdx, "CC0-1.0");
    assert.equal(license.attributionRequired, false);
    assert.match(license.promptSha256, /^[0-9a-f]{64}$/);
    for (const filename of ["hero.png", "texture.png", "preview.webp"]) {
      assert.match(license.assets[filename].sha256, /^[0-9a-f]{64}$/);
      const metadata = await sharp(fileURLToPath(new URL(filename, root))).metadata();
      assert.ok(metadata.width > 0 && metadata.height > 0);
    }
  }
});
