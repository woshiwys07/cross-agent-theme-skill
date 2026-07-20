import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, extname, isAbsolute, join, resolve } from "node:path";

import { ThemeSkillError } from "./errors.mjs";
import { commitStagedThemeAsset } from "./theme-asset-commit.mjs";

export { commitStagedThemeAsset } from "./theme-asset-commit.mjs";

const TEMPLATE = new URL("../assets/templates/workbuddy.css", import.meta.url);
const ALLOWED_IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);

function safeThemeId(value) {
  const id = String(value)
    .toLocaleLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return id || "generated-theme";
}

function assertLocalImage(imagePath) {
  if (/^[a-z]+:\/\//i.test(imagePath)) {
    throw new ThemeSkillError("THEME_ASSET_REMOTE", "主题图片必须是本地文件。", {
      imagePath,
    });
  }
  const extension = extname(imagePath).toLocaleLowerCase();
  if (!ALLOWED_IMAGE_EXTENSIONS.has(extension)) {
    throw new ThemeSkillError(
      "THEME_ASSET_UNSUPPORTED",
      "主题图片仅支持 PNG、JPEG、WebP 或 GIF。",
      { extension },
    );
  }
  return extension === ".jpeg" ? ".jpg" : extension;
}

async function copyThemeImage(projectDir, imageId, sourceImage) {
  if (!sourceImage) return null;
  if (typeof sourceImage === "object") {
    return commitStagedThemeAsset({ projectDir, imageId, snapshot: sourceImage });
  }
  const extension = assertLocalImage(sourceImage);
  const source = isAbsolute(sourceImage) ? sourceImage : resolve(sourceImage);
  const assetDirectory = join(projectDir, "assets");
  const filename = `${imageId}${extension}`;
  await mkdir(assetDirectory, { recursive: true });
  await copyFile(source, join(assetDirectory, filename));
  return `assets/${filename}`;
}

function renderCss(template, brief) {
  let css = template.replaceAll("{{mode}}", brief.mode);
  for (const [name, value] of Object.entries(brief.colors)) {
    css = css.replaceAll(`{{${name}}}`, value);
  }
  if (/\{\{[^}]+\}\}/.test(css)) {
    throw new ThemeSkillError("THEME_TEMPLATE_INCOMPLETE", "主题模板仍有未解析变量。");
  }
  if (/@import|url\(\s*["']?https?:/i.test(css)) {
    throw new ThemeSkillError("THEME_REMOTE_RESOURCE", "主题 CSS 不能引用远程资源。");
  }
  return css;
}

function verificationProfile() {
  return {
    contexts: [
      {
        name: "home",
        when: { any: [".wb-home-page"] },
        required: [
          { name: "home-header", any: [".wb-home-header"] },
          { name: "home-composer", any: [".wb-home-composer"] },
        ],
        recommended: [{ name: "quick-actions", any: [".quick-actions"] }],
      },
      {
        name: "conversation",
        when: { any: [".chat-container:not(.chat-container--welcome)"] },
        required: [
          {
            name: "conversation-composer",
            any: [
              ".chat-container:not(.chat-container--welcome) [role='textbox'][contenteditable='true']",
            ],
          },
        ],
      },
    ],
  };
}

export async function createWorkBuddyThemeProject({
  brief,
  outputDir,
  heroImage = null,
  textureImage = null,
}) {
  const projectDir = resolve(outputDir);
  const cssPath = join(projectDir, "workbuddy.css");
  const manifestPath = join(projectDir, "theme.json");
  await mkdir(projectDir, { recursive: true });

  const template = await readFile(TEMPLATE, "utf8");
  const css = renderCss(template, brief);
  const manifest = {
    schemaVersion: 1,
    id: safeThemeId(brief.id),
    displayName: brief.displayName,
    version: "1.0.0",
    targets: {
      workbuddy: {
        css: basename(cssPath),
        verification: verificationProfile(),
      },
    },
  };

  const hero = await copyThemeImage(projectDir, "hero", heroImage);
  const texture = await copyThemeImage(projectDir, "texture", textureImage);
  const images = { ...(hero ? { hero } : {}), ...(texture ? { texture } : {}) };
  if (Object.keys(images).length) manifest.images = images;

  await writeFile(cssPath, css, "utf8");
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  return { projectDir, manifestPath, cssPath };
}
