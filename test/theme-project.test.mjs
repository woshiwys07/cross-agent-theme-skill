import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import sharp from "sharp";

import { createThemeBrief } from "../src/theme-brief.mjs";
import { createWorkBuddyThemeProject } from "../src/theme-project.mjs";

test("creates a CodeDrobe source project without external resources", async () => {
  const outputDir = await mkdtemp(join(tmpdir(), "theme-project-"));
  try {
    const result = await createWorkBuddyThemeProject({
      brief: await createThemeBrief({ preset: "sakura" }),
      outputDir,
    });
    const manifest = JSON.parse(await readFile(result.manifestPath, "utf8"));
    const css = await readFile(result.cssPath, "utf8");

    assert.equal(manifest.schemaVersion, 1);
    assert.equal(manifest.targets.workbuddy.css, "workbuddy.css");
    assert.match(css, /--theme-accent:\s*#C14773/i);
    assert.doesNotMatch(css, /@import|url\(\s*["']?https?:/i);
    assert.match(css, /\.wb-home-header\s*\{[^{}]*min-height:\s*270px/i);
    assert.match(css, /\.quick-actions__item[^{}]*\{[^{}]*backdrop-filter:\s*blur\(16px\)/i);
    assert.match(css, /\.wb-home-composer__input-slot[^{}]*\{[^{}]*box-shadow:\s*[^;{}]*inset 0 1px/i);
    assert.match(css, /:focus-visible\s*\{[^{}]*outline:\s*2px solid var\(--theme-accent\)\s*!important/i);
    assert.match(
      css,
      /html\.codedrobe-host-workbuddy\[data-codedrobe-theme="sakura"\]\s+\.teams-content-wrapper\s*\{[^{}]*var\(--codedrobe-image-texture,\s*none\)\s+right top\s*\/\s*cover\s+no-repeat/i,
    );
    assert.match(
      css,
      /html\.codedrobe-host-workbuddy\[data-codedrobe-theme="sakura"\]\s+\.chat-container:not\(\.chat-container--welcome\)\s*\{[^{}]*backdrop-filter:\s*blur\(2px\)/i,
    );
    assert.match(
      css,
      /html\.codedrobe-host-workbuddy\[data-codedrobe-theme="sakura"\]\s+\.chat-container:not\(\.chat-container--welcome\)\s*\{[^{}]*background:\s*linear-gradient\([^;{}]*var\(--theme-surface\)\s+18%/i,
    );
    assert.match(
      css,
      /html\.codedrobe-host-workbuddy\[data-codedrobe-theme="sakura"\]\s+\.wb-home-composer__input-slot\s*>\s*section\s*\{[^{}]*var\(--theme-surface-strong\)\s+96%/i,
    );
    assert.match(
      css,
      /html\.codedrobe-host-workbuddy\[data-codedrobe-theme="sakura"\]\s+\.chat-container:not\(\.chat-container--welcome\)\s+:is\(table,\s*pre,\s*blockquote\)\s*\{[^{}]*var\(--theme-surface\)\s+97%/i,
    );
    assert.match(
      css,
      /section:has\(\[role="textbox"\]\):focus-within\s*\{[^{}]*box-shadow:[^{}]*0 0 0 2px var\(--theme-accent\)/i,
    );
    assert.match(
      css,
      /\[role="textbox"\]\[contenteditable="true"\]\s*\{[^{}]*background:\s*transparent\s*!important[^{}]*border:\s*0\s*!important[^{}]*box-shadow:\s*none\s*!important[^{}]*outline:\s*none\s*!important/is,
    );
    assert.doesNotMatch(css, /\[contenteditable="true"\]\):focus-visible/);
    assert.match(
      css,
      /html\.codedrobe-host-workbuddy\[data-codedrobe-theme="sakura"\][^{}]*\{[^{}]*var\(--codedrobe-image-texture,\s*none\)\s+right top\s*\/\s*cover\s+no-repeat/i,
    );
    assert.match(
      css,
      /linear-gradient\(135deg,\s*color-mix\(in srgb,\s*var\(--theme-bg\)\s+34%,\s*transparent\),\s*color-mix\(in srgb,\s*var\(--theme-surface\)\s+28%,\s*transparent\)\)/i,
    );
    assert.match(css, /\.group-messages\s*\{[^{}]*background:\s*transparent\s*!important/i);
    assert.match(
      css,
      /\.cb-assistant-message\s*\{[^{}]*background:[^{}]*var\(--theme-surface\)/i,
    );
    assert.match(css, /\.cb-markdown\s*\{[^{}]*color:\s*var\(--theme-text\)\s*!important/i);
    assert.doesNotMatch(css, /\.(?:[a-z][a-z0-9-]*)?_[a-z0-9]+_[a-z0-9]+/i);
    assert.doesNotMatch(css, /nth-child/i);
    const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
    assert.doesNotMatch(cssWithoutComments, /(?:^|[;{])\s*content\s*:/im);
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
});

test("copies a local reference image into the theme project", async () => {
  const outputDir = await mkdtemp(join(tmpdir(), "theme-project-"));
  const heroImage = join(outputDir, "source.png");
  try {
    await sharp({
      create: { width: 2, height: 2, channels: 3, background: "#E56B9F" },
    })
      .png()
      .toFile(heroImage);

    const result = await createWorkBuddyThemeProject({
      brief: await createThemeBrief({ imagePath: heroImage }),
      outputDir: join(outputDir, "generated"),
      heroImage,
    });
    const manifest = JSON.parse(await readFile(result.manifestPath, "utf8"));

    assert.equal(manifest.images.hero, "assets/hero.png");
    assert.equal(
      await readFile(join(result.projectDir, "assets", "hero.png"), "base64"),
      await readFile(heroImage, "base64"),
    );
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
});

test("copies a separate local texture into the CodeDrobe manifest", async () => {
  const outputDir = await mkdtemp(join(tmpdir(), "theme-texture-"));
  const textureImage = join(outputDir, "source.png");
  try {
    await sharp({
      create: { width: 2, height: 2, channels: 3, background: "#F9EAF0" },
    })
      .png()
      .toFile(textureImage);

    const result = await createWorkBuddyThemeProject({
      brief: await createThemeBrief({ preset: "sakura" }),
      outputDir: join(outputDir, "project"),
      textureImage,
    });
    const manifest = JSON.parse(await readFile(result.manifestPath, "utf8"));

    assert.equal(manifest.images.texture, "assets/texture.png");
    assert.equal(
      await readFile(join(result.projectDir, "assets", "texture.png"), "base64"),
      await readFile(textureImage, "base64"),
    );
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
});

test("rejects unsupported hero image extensions", async () => {
  const outputDir = await mkdtemp(join(tmpdir(), "theme-project-"));
  try {
    await assert.rejects(
      createWorkBuddyThemeProject({
        brief: await createThemeBrief({ preset: "sakura" }),
        outputDir,
        heroImage: join(outputDir, "hero.svg"),
      }),
      { code: "THEME_ASSET_UNSUPPORTED" },
    );
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
});
