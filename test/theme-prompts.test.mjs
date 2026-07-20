import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { listThemePacks } from "../src/theme-library.mjs";

test("provides one safe GPT Image 2 prompt per theme", async () => {
  for (const id of await listThemePacks()) {
    const prompt = await readFile(new URL(`../assets/prompts/${id}-hero.md`, import.meta.url), "utf8");
    assert.match(prompt, /16:9/);
    assert.match(prompt, /no text/i);
    assert.match(prompt, /no logo/i);
    assert.match(prompt, /no people/i);
    assert.match(prompt, /safe area/i);
  }
});
