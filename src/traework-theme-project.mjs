import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, extname, isAbsolute, join, resolve } from "node:path";

import { ThemeSkillError } from "./errors.mjs";
import { commitStagedThemeAsset } from "./theme-asset-commit.mjs";

const TEMPLATE = new URL("../assets/templates/traework.css", import.meta.url);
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
    throw new ThemeSkillError("THEME_TEMPLATE_INCOMPLETE", "TRAE 主题模板仍有未解析变量。");
  }
  if (/@import|url\(\s*["']?https?:/i.test(css)) {
    throw new ThemeSkillError("THEME_REMOTE_RESOURCE", "主题 CSS 不能引用远程资源。");
  }
  return css;
}

function verificationProfile() {
  const editor = ".chat-input-v2-input-box-editable[contenteditable='true']";
  return {
    contexts: [
      {
        name: "home",
        when: { any: [".panel-container"] },
        required: [
          { name: "home-canvas", any: [".panel-content"] },
          { name: "home-content", any: [".initial-chat-panel"] },
          { name: "home-composer", any: [".messageInputContainer"] },
          { name: "home-editor", any: [editor] },
        ],
        recommended: [{ name: "sidebar", any: [".task-list-base", ".task-list-panel"] }],
      },
      {
        name: "conversation",
        when: { any: [".solo-lite-layout"] },
        required: [
          { name: "conversation-canvas", any: [".solo-lite-chat-panel-container"] },
          { name: "message-scroller", any: [".virtualized-message-list-view__scroller"] },
          { name: "conversation-composer", any: [".messageInputContainer"] },
          { name: "conversation-editor", any: [editor] },
        ],
      },
      {
        name: "long-table",
        when: { any: [".markdown-table-outer-wrapper"] },
        required: [{ name: "markdown-table", any: [".markdown-table"] }],
      },
      {
        name: "long-code",
        when: { any: [".code-block-wrapper"] },
        required: [{ name: "code-block", any: [".code-block-content"] }],
      },
      {
        name: "overlay",
        when: { any: [".monaco-menu-container"] },
        required: [{ name: "menu", any: [".monaco-menu"] }],
      },
      {
        name: "settings",
        when: { any: [".solo-lite-settings-overlay"] },
        required: [
          { name: "settings-shell", any: [".solo-lite-settings-content"] },
          { name: "settings-sidebar", any: [".icube-settings-sidebar-container"] },
          { name: "settings-content", any: [".icube-settings-content"] },
        ],
      },
    ],
  };
}

export async function createTraeWorkThemeProject({
  brief,
  outputDir,
  heroImage = null,
  textureImage = null,
}) {
  const projectDir = resolve(outputDir);
  const cssPath = join(projectDir, "traework.css");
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
      traework: {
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
