import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import sharp from "sharp";

import { createThemeBrief } from "../src/theme-brief.mjs";
import { stageDistinctReferenceAssets } from "../src/reference-assets.mjs";
import * as themeProject from "../src/theme-project.mjs";

const { createWorkBuddyThemeProject } = themeProject;

async function temporaryFiles(root) {
  try {
    return (await readdir(root, { recursive: true })).filter((name) => (
      name.endsWith(".tmp") || name.endsWith(".backup")
    ));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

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

test("rejects a staged snapshot replaced before generator copy without committing bad content", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-project-snapshot-replaced-"));
  const reference = join(root, "reference.png");
  const hero = join(root, "hero.png");
  const outputDir = join(root, "project");
  let staged = null;
  try {
    await writeFile(reference, "private reference bytes");
    await writeFile(hero, "valid generated hero bytes");
    staged = await stageDistinctReferenceAssets({
      referencePath: reference,
      finalAssets: [{ role: "hero", path: hero }],
    });
    await writeFile(staged.assets[0].path, "private reference bytes");

    await assert.rejects(createWorkBuddyThemeProject({
      brief: await createThemeBrief({ preset: "sakura" }),
      outputDir,
      heroImage: staged.assets[0],
    }), { code: "THEME_ASSET_SNAPSHOT_MISMATCH" });

    await assert.rejects(access(join(outputDir, "assets", "hero.png")), { code: "ENOENT" });
    assert.deepEqual(await temporaryFiles(outputDir), []);
  } finally {
    await staged?.cleanup();
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects a staged snapshot changed during generator copy and removes its temporary target", async () => {
  assert.equal(typeof themeProject.commitStagedThemeAsset, "function");
  const root = await mkdtemp(join(tmpdir(), "theme-project-snapshot-race-"));
  const source = join(root, "hero.png");
  const projectDir = join(root, "project");
  const original = Buffer.alloc(200_000, 0x68);
  const tampered = Buffer.alloc(200_000, 0x72);
  let changed = false;
  try {
    await writeFile(source, original);
    const snapshot = {
      role: "hero",
      path: source,
      name: "hero.png",
      mediaType: "image/png",
      size: original.length,
      sha256: createHash("sha256").update(original).digest("hex"),
    };

    await assert.rejects(themeProject.commitStagedThemeAsset({
      projectDir, imageId: "hero", snapshot,
    }, {
      afterSourceRead: async () => {
        if (changed) return;
        changed = true;
        await writeFile(source, tampered);
      },
    }), { code: "THEME_ASSET_SNAPSHOT_MISMATCH" });

    assert.equal(changed, true);
    await assert.rejects(access(join(projectDir, "assets", "hero.png")), { code: "ENOENT" });
    assert.deepEqual(await temporaryFiles(projectDir), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("restores an existing final when temporary promotion fails", async () => {
  assert.equal(typeof themeProject.commitStagedThemeAsset, "function");
  const root = await mkdtemp(join(tmpdir(), "theme-project-rollback-"));
  const source = join(root, "hero.png");
  const projectDir = join(root, "project");
  const assetDirectory = join(projectDir, "assets");
  const finalPath = join(assetDirectory, "hero.png");
  const oldBytes = Buffer.from("previous verified hero bytes");
  const newBytes = Buffer.from("new verified hero bytes");
  try {
    await writeFile(source, newBytes);
    await mkdir(assetDirectory, { recursive: true });
    await writeFile(finalPath, oldBytes);
    const snapshot = {
      role: "hero",
      path: source,
      name: "hero.png",
      mediaType: "image/png",
      size: newBytes.length,
      sha256: createHash("sha256").update(newBytes).digest("hex"),
    };

    await assert.rejects(themeProject.commitStagedThemeAsset({
      projectDir, imageId: "hero", snapshot,
    }, {
      createId: () => "rollback-test",
      renameFile: async (from, to) => {
        if (from.endsWith(".tmp") && !from.endsWith(".restore.tmp") && to === finalPath) {
          throw Object.assign(new Error("synthetic promotion failure"), { code: "EACCES" });
        }
        return rename(from, to);
      },
    }), { code: "THEME_ASSET_SNAPSHOT_MISMATCH" });

    assert.deepEqual(await readFile(finalPath), oldBytes);
    assert.deepEqual(await temporaryFiles(projectDir), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("retries a transient backup restore failure and leaves no backup residue", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-project-rollback-retry-"));
  const source = join(root, "hero.png");
  const projectDir = join(root, "project");
  const assetDirectory = join(projectDir, "assets");
  const finalPath = join(assetDirectory, "hero.png");
  const oldBytes = Buffer.from("previous hero for retry");
  const newBytes = Buffer.from("new hero for retry");
  let restoreAttempts = 0;
  try {
    await writeFile(source, newBytes);
    await mkdir(assetDirectory, { recursive: true });
    await writeFile(finalPath, oldBytes);
    await assert.rejects(themeProject.commitStagedThemeAsset({
      projectDir,
      imageId: "hero",
      snapshot: {
        role: "hero",
        path: source,
        name: "hero.png",
        mediaType: "image/png",
        size: newBytes.length,
        sha256: createHash("sha256").update(newBytes).digest("hex"),
      },
    }, {
      createId: () => "rollback-retry-test",
      renameFile: async (from, to) => {
        if (from.endsWith(".tmp") && !from.endsWith(".restore.tmp") && to === finalPath) {
          throw Object.assign(new Error("synthetic promotion failure"), { code: "EACCES" });
        }
        if ((from.endsWith(".backup") || from.endsWith(".restore.tmp")) && to === finalPath) {
          restoreAttempts += 1;
          if (restoreAttempts === 1) {
            throw Object.assign(new Error("transient restore failure"), { code: "EBUSY" });
          }
        }
        return rename(from, to);
      },
    }), { code: "THEME_ASSET_SNAPSHOT_MISMATCH" });

    assert.equal(restoreAttempts, 2);
    assert.deepEqual(await readFile(finalPath), oldBytes);
    assert.deepEqual(await temporaryFiles(projectDir), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("preserves a readable old backup when promotion and every restore attempt fail", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-project-rollback-persistent-"));
  const source = join(root, "hero.png");
  const projectDir = join(root, "project");
  const assetDirectory = join(projectDir, "assets");
  const finalPath = join(assetDirectory, "hero.png");
  const oldBytes = Buffer.from("previous verified hero kept in backup");
  const newBytes = Buffer.from("new hero that cannot be promoted");
  const conflictBytes = Buffer.from("unverified conflicting final");
  const oldHash = createHash("sha256").update(oldBytes).digest("hex");
  let restoreAttempts = 0;
  let reportedBackupPath = null;
  try {
    await writeFile(source, newBytes);
    await mkdir(assetDirectory, { recursive: true });
    await writeFile(finalPath, oldBytes);

    await assert.rejects(themeProject.commitStagedThemeAsset({
      projectDir,
      imageId: "hero",
      snapshot: {
        role: "hero",
        path: source,
        name: "hero.png",
        mediaType: "image/png",
        size: newBytes.length,
        sha256: createHash("sha256").update(newBytes).digest("hex"),
      },
    }, {
      createId: () => "rollback-persistent-test",
      renameFile: async (from, to) => {
        if (from.endsWith(".tmp") && !from.endsWith(".restore.tmp") && to === finalPath) {
          throw Object.assign(new Error("synthetic promotion failure"), { code: "EACCES" });
        }
        if ((from.endsWith(".backup") || from.endsWith(".restore.tmp")) && to === finalPath) {
          restoreAttempts += 1;
          throw Object.assign(new Error("persistent restore failure"), { code: "EBUSY" });
        }
        return rename(from, to);
      },
      removeFile: async (path, options) => {
        await rm(path, options);
        if (path === finalPath) await writeFile(finalPath, conflictBytes);
      },
    }), (error) => {
      assert.equal(error.code, "THEME_ASSET_SNAPSHOT_MISMATCH");
      reportedBackupPath = error.details.backupPath;
      return true;
    });

    assert.equal(restoreAttempts, 3);
    assert.ok(reportedBackupPath);
    const preserved = await readFile(reportedBackupPath);
    assert.equal(createHash("sha256").update(preserved).digest("hex"), oldHash);
    assert.deepEqual(preserved, oldBytes);
    assert.deepEqual(await readFile(finalPath), conflictBytes);
    assert.deepEqual(await temporaryFiles(projectDir), [
      join("assets", ".hero-rollback-persistent-test.backup"),
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("commit rejects an over-limit declared snapshot before copying it", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-project-size-limit-"));
  const source = join(root, "hero.png");
  const bytes = Buffer.alloc(9, 0x68);
  try {
    await writeFile(source, bytes);
    await assert.rejects(themeProject.commitStagedThemeAsset({
      projectDir: join(root, "project"),
      imageId: "hero",
      snapshot: {
        role: "hero",
        path: source,
        name: "hero.png",
        mediaType: "image/png",
        size: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      },
    }, { maxAssetBytes: 8 }), { code: "THEME_ASSET_SIZE_INVALID" });
    assert.deepEqual(await temporaryFiles(join(root, "project")), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
