import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { createThemeBrief } from "../src/theme-brief.mjs";
import { createTraeThemeProject } from "../src/trae-theme-project.mjs";

test("creates a declarative Trae color theme extension without executable content", async () => {
  const outputDir = await mkdtemp(join(tmpdir(), "trae-theme-project-"));
  try {
    const result = await createTraeThemeProject({
      brief: await createThemeBrief({ preset: "sakura" }),
      outputDir,
    });
    const manifest = JSON.parse(await readFile(result.manifestPath, "utf8"));
    const theme = JSON.parse(await readFile(result.themePath, "utf8"));
    const serialized = JSON.stringify({ manifest, theme });

    assert.equal(result.extensionId, "cross-agent-theme.cross-agent-theme-sakura");
    assert.equal(result.themeLabel, "Cross Agent · 樱花");
    assert.equal(manifest.engines.vscode, "^1.107.0");
    assert.deepEqual(manifest.categories, ["Themes"]);
    assert.deepEqual(manifest.files, ["themes/sakura-color-theme.json"]);
    assert.equal(manifest.contributes.themes.length, 1);
    assert.equal(manifest.contributes.themes[0].label, result.themeLabel);
    assert.equal(manifest.contributes.themes[0].uiTheme, "vs");
    assert.equal(manifest.main, undefined);
    assert.equal(manifest.browser, undefined);
    assert.equal(manifest.activationEvents, undefined);
    assert.equal(manifest.scripts, undefined);
    assert.equal(theme.colors["editor.background"], "#FFF8FA");
    assert.equal(theme.colors["focusBorder"], "#C14773");
    assert.ok(Array.isArray(theme.tokenColors));
    assert.ok(theme.semanticTokenColors);
    assert.doesNotMatch(serialized, /@import|https?:\/\/|javascript:/i);
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
});
