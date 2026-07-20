import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import sharp from "sharp";

import { createThemeBrief } from "../src/theme-brief.mjs";
import { stageDistinctReferenceAssets } from "../src/reference-assets.mjs";

test("creates a selector-disciplined CodeDrobe traework project", async () => {
  const { createTraeWorkThemeProject } = await import("../src/traework-theme-project.mjs");
  const outputDir = await mkdtemp(join(tmpdir(), "traework-theme-project-"));
  const heroImage = join(outputDir, "hero-source.png");
  const textureImage = join(outputDir, "texture-source.png");
  try {
    await sharp({
      create: { width: 2, height: 2, channels: 3, background: "#E56B9F" },
    }).png().toFile(heroImage);
    await sharp({
      create: { width: 2, height: 2, channels: 3, background: "#F9EAF0" },
    }).png().toFile(textureImage);

    const result = await createTraeWorkThemeProject({
      brief: await createThemeBrief({ preset: "sakura" }),
      outputDir: join(outputDir, "project"),
      heroImage,
      textureImage,
    });
    const manifest = JSON.parse(await readFile(result.manifestPath, "utf8"));
    const css = await readFile(result.cssPath, "utf8");

    assert.equal(manifest.targets.traework.css, "traework.css");
    assert.deepEqual(manifest.images, {
      hero: "assets/hero.png",
      texture: "assets/texture.png",
    });
    assert.deepEqual(
      manifest.targets.traework.verification.contexts.map((item) => item.name),
      ["home", "conversation", "long-table", "long-code", "overlay", "settings"],
    );
    const tableContext = manifest.targets.traework.verification.contexts.find(
      (item) => item.name === "long-table",
    );
    const codeContext = manifest.targets.traework.verification.contexts.find(
      (item) => item.name === "long-code",
    );
    assert.deepEqual(tableContext.when.any, [".markdown-table-outer-wrapper"]);
    assert.deepEqual(tableContext.required, [
      { name: "markdown-table", any: [".markdown-table"] },
    ]);
    assert.deepEqual(codeContext.when.any, [".code-block-wrapper"]);
    assert.deepEqual(codeContext.required, [
      { name: "code-block", any: [".code-block-content"] },
    ]);

    assert.match(css, /:root\.codedrobe-host-traework\s*\{[^{}]*--theme-accent:\s*#C14773/is);
    assert.match(css, /\.panel-content/);
    assert.match(css, /\.solo-lite-chat-panel-container/);
    assert.match(css, /--codedrobe-image-hero/);
    assert.match(css, /--codedrobe-image-texture/);
    assert.match(css, /\.task-list-panel/);
    assert.match(css, /\.markdown-renderer/);
    assert.match(
      css,
      /\.markdown-renderer\s+:is\([^)]*\.markdown-p[^)]*\)\s*\{[^{}]*color:\s*var\(--theme-text\)\s*!important/is,
    );
    assert.match(
      css,
      /\.markdown-renderer\s+:is\([^)]*span[^)]*a[^)]*del[^)]*\)\s*\{[^{}]*color:\s*var\(--theme-text\)\s*!important/is,
    );
    assert.match(
      css,
      /\.markdown-renderer\s+:not\(pre\)\s*>\s*code\s*\{[^{}]*color:\s*var\(--theme-text\)\s*!important[^{}]*background:\s*var\(--theme-accent-soft\)\s*!important/is,
    );
    assert.match(
      css,
      /\.user-message__text-box\s+:is\([^)]*\.user-message-query-text[^)]*\)\s*\{[^{}]*color:\s*var\(--theme-text\)\s*!important/is,
    );
    assert.match(
      css,
      /\.mode-switcher-btn\s+:is\(button, span\)\s*\{[^{}]*color:\s*var\(--theme-text\)\s*!important/is,
    );
    assert.match(
      css,
      /\.welcomeTitleWrapper\s+:is\(div, span, svg\)\s*\{[^{}]*color:\s*var\(--theme-text\)\s*!important/is,
    );
    assert.match(
      css,
      /\.chat-input-v2-input-box-editable\[contenteditable="true"\]\s+\.chat-input-v2__paragraph\s*\{[^{}]*color:\s*var\(--theme-text\)\s*!important/is,
    );
    assert.match(
      css,
      /\.solo-lite-settings-content\s+:is\(div, span, p, label, button, a, input, textarea, svg\)\s*\{[^{}]*color:\s*var\(--theme-text\)\s*!important/is,
    );
    assert.match(
      css,
      /\.soloLiteMenubarActions\s+:is\(button, svg\)\s*\{[^{}]*color:\s*var\(--theme-text\)\s*!important/is,
    );
    assert.match(
      css,
      /\.showcase-content-wrapper\s*\{[^{}]*background:\s*color-mix\(in srgb, var\(--theme-text\) 94%, transparent\)\s*!important/is,
    );
    assert.match(
      css,
      /\.showcase-content-wrapper\s+:is\(div, span, svg\)\s*\{[^{}]*color:\s*var\(--theme-surface-strong\)\s*!important/is,
    );
    assert.match(css, /\.virtualized-message-list-view__scroller/);
    assert.match(css, /\.markdown-table/);
    assert.match(css, /\.code-block-wrapper/);
    assert.match(css, /\.monaco-menu/);
    assert.match(css, /\.solo-lite-settings-overlay/);
    assert.match(css, /\.solo-lite-settings-content/);
    assert.match(
      css,
      /\.messageInputContainer:focus-within\s*\{[^{}]*box-shadow:[^{}]*0 0 0 2px var\(--theme-accent\)/is,
    );
    assert.match(
      css,
      /\.chat-input-v2-input-box-editable\[contenteditable="true"\]\s*\{[^{}]*background:\s*transparent\s*!important[^{}]*border:\s*0\s*!important[^{}]*box-shadow:\s*none\s*!important[^{}]*outline:\s*none\s*!important/is,
    );
    assert.doesNotMatch(css, /@import|url\(\s*["']?https?:/i);
    assert.doesNotMatch(css, /nth-child/i);
    assert.doesNotMatch(css, /scene-showcase-module__|codeText-EfGUmh|taskHeader-JOoVV4|___[A-Za-z0-9_-]+/);
    const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
    assert.doesNotMatch(cssWithoutComments, /(?:^|[;{])\s*content\s*:/im);
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
});

test("commits a verified staged snapshot into a TraeWork project", async () => {
  const { createTraeWorkThemeProject } = await import("../src/traework-theme-project.mjs");
  const root = await mkdtemp(join(tmpdir(), "traework-staged-project-"));
  const reference = join(root, "reference.png");
  const hero = join(root, "hero.png");
  const heroBytes = Buffer.from("verified traework generated hero");
  let staged = null;
  try {
    await writeFile(reference, "private reference");
    await writeFile(hero, heroBytes);
    staged = await stageDistinctReferenceAssets({
      referencePath: reference,
      finalAssets: [{ role: "hero", path: hero }],
    });

    const result = await createTraeWorkThemeProject({
      brief: await createThemeBrief({ preset: "sakura" }),
      outputDir: join(root, "project"),
      heroImage: staged.assets[0],
    });

    assert.deepEqual(await readFile(join(result.projectDir, "assets", "hero.png")), heroBytes);
    assert.equal(
      (await readdir(result.projectDir, { recursive: true })).some((name) => name.endsWith(".tmp")),
      false,
    );
  } finally {
    await staged?.cleanup();
    await rm(root, { recursive: true, force: true });
  }
});
