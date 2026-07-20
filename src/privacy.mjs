import { lstat, realpath, unlink } from "node:fs/promises";
import { extname, isAbsolute, join, relative, resolve, sep } from "node:path";

import { ThemeSkillError } from "./errors.mjs";

const SAFE_SELECTORS = new Set([
  ":root", "html", "body", "[data-shell]", "[data-sidebar]", "[data-workspace]",
  "[data-home]", "[data-conversation]", "[data-chat]", "[data-messages]",
  "[data-message]", "[data-composer]", "[data-editor]", "[data-code-surface]",
  "[data-overlay]", "[data-settings]", "[data-modal]", "[data-menu]",
]);
const SAFE_ROLES = new Set([
  "alert", "alertdialog", "application", "article", "banner", "button", "cell",
  "checkbox", "code", "combobox", "complementary", "contentinfo", "definition",
  "dialog", "directory", "document", "feed", "figure", "form", "generic", "grid",
  "gridcell", "group", "heading", "img", "link", "list", "listbox", "listitem",
  "log", "main", "marquee", "math", "menu", "menubar", "menuitem",
  "menuitemcheckbox", "menuitemradio", "navigation", "none", "note", "option",
  "paragraph", "presentation", "progressbar", "radio", "radiogroup", "region", "row",
  "rowgroup", "rowheader", "scrollbar", "search", "searchbox", "separator", "slider",
  "spinbutton", "status", "switch", "tab", "table", "tablist", "tabpanel", "term",
  "textbox", "timer", "toolbar", "tooltip", "tree", "treegrid", "treeitem",
]);
const SAFE_TAGS = new Set([
  "a", "article", "aside", "audio", "blockquote", "body", "button", "canvas", "circle",
  "code", "div", "footer", "form", "g", "h1", "h2", "h3", "h4", "h5", "h6",
  "header", "html", "img", "input", "label", "li", "line", "main", "nav", "ol",
  "option", "p", "path", "polygon", "polyline", "pre", "rect", "section", "select",
  "span", "svg", "table", "tbody", "td", "textarea", "tfoot", "th", "thead", "tr",
  "ul", "video",
]);
const SAFE_INPUT_TYPES = new Set([
  "button", "checkbox", "color", "date", "datetime-local", "email", "file", "hidden",
  "image", "month", "number", "password", "radio", "range", "reset", "search", "submit",
  "tel", "text", "time", "url", "week",
]);
const SAFE_CSS_VALUES = new Map([
  ["display", new Set([
    "block", "contents", "flex", "flow-root", "grid", "inline", "inline-block",
    "inline-flex", "inline-grid", "list-item", "none", "table", "table-cell", "table-row",
  ])],
  ["position", new Set(["static", "relative", "absolute", "fixed", "sticky"])],
  ["overflow", new Set(["visible", "hidden", "clip", "scroll", "auto"])],
  ["overflowx", new Set(["visible", "hidden", "clip", "scroll", "auto"])],
  ["overflowy", new Set(["visible", "hidden", "clip", "scroll", "auto"])],
  ["visibility", new Set(["visible", "hidden", "collapse"])],
  ["pointerevents", new Set(["auto", "none"])],
  ["flexdirection", new Set(["row", "row-reverse", "column", "column-reverse"])],
  ["alignitems", new Set(["normal", "stretch", "center", "start", "end", "flex-start", "flex-end", "baseline"])],
  ["justifycontent", new Set([
    "normal", "stretch", "center", "start", "end", "flex-start", "flex-end",
    "space-between", "space-around", "space-evenly",
  ])],
]);
const SAFE_NUMBER_KEYS = new Set([
  "x", "y", "width", "height", "top", "right", "bottom", "left", "zindex",
  "opacity", "scrollwidth", "scrollheight", "scrolltop", "scrollleft",
  "clientwidth", "clientheight", "offsetwidth", "offsetheight", "depth", "index",
  "count", "childcount", "rowcount", "columncount",
]);
const SAFE_BOOLEAN_KEYS = new Set([
  "visible", "hidden", "disabled", "checked", "selected", "expanded", "focused",
  "editable", "readonly", "required", "active", "modal", "pressed", "multiline",
]);
const SAFE_CONTAINER_KEYS = new Set([
  "children", "childnodes", "nodes", "bounds", "rect", "layout", "state", "states",
  "style", "viewport", "scroll", "box",
]);

const GLOB_PATTERN = /[*?[\]{}]/;
const SCREENSHOT_EXTENSIONS = new Set([".png", ".webp", ".jpg", ".jpeg"]);

function normalizedKey(key) {
  return key.replace(/[-_]/g, "").toLowerCase();
}

function isSafeStructuralString(key, value) {
  const candidate = value.toLowerCase();
  if (key === "selector") return SAFE_SELECTORS.has(candidate);
  if (key === "role") return SAFE_ROLES.has(candidate);
  if (key === "tagname" || key === "nodename") return SAFE_TAGS.has(candidate);
  if (key === "inputtype") return SAFE_INPUT_TYPES.has(candidate);
  return SAFE_CSS_VALUES.get(key)?.has(candidate) === true;
}

function sanitizeArray(value) {
  const result = [];
  for (const child of value) {
    if (!child || typeof child !== "object") continue;
    result.push(Array.isArray(child) ? sanitizeArray(child) : sanitizeObject(child));
  }
  return result;
}

function sanitizeObject(value) {
  const result = {};
  for (const [key, child] of Object.entries(value)) {
    const normalized = normalizedKey(key);
    let clean;
    if (typeof child === "string" && isSafeStructuralString(normalized, child)) {
      clean = child;
    } else if (SAFE_NUMBER_KEYS.has(normalized) && typeof child === "number" && Number.isFinite(child)) {
      clean = child;
    } else if (SAFE_BOOLEAN_KEYS.has(normalized) && typeof child === "boolean") {
      clean = child;
    } else if (SAFE_CONTAINER_KEYS.has(normalized) && child && typeof child === "object") {
      clean = Array.isArray(child) ? sanitizeArray(child) : sanitizeObject(child);
    } else {
      continue;
    }
    Object.defineProperty(result, key, {
      configurable: true,
      enumerable: true,
      value: clean,
      writable: true,
    });
  }
  return result;
}

export function sanitizeEvidence(value) {
  if (Array.isArray(value)) return sanitizeArray(value);
  if (!value || typeof value !== "object") return undefined;
  return sanitizeObject(value);
}

function screenshotError(code, message, details) {
  return new ThemeSkillError(code, message, details);
}

function pathKey(filename) {
  const absolute = resolve(filename);
  return process.platform === "win32" ? absolute.toLowerCase() : absolute;
}

function isOutside(root, filename) {
  const path = relative(root, filename);
  return path === "" || path === ".." || path.startsWith(`..${sep}`) || isAbsolute(path);
}

async function validateTrustedRoot(value) {
  if (typeof value !== "string" || value.trim().length === 0 || value.includes("\0")) {
    throw screenshotError(
      "SCREENSHOT_TRUSTED_ROOT_REQUIRED",
      "清理瞬时截图必须显式提供 Agent 独占的 trustedRoot。",
      { trustedRoot: value },
    );
  }
  const absolute = resolve(value);
  const details = await safeLstat(absolute);
  if (!details || details.isSymbolicLink() || !details.isDirectory()) {
    throw screenshotError(
      "SCREENSHOT_TRUSTED_ROOT_INVALID",
      "trustedRoot 必须是已存在的普通目录，不能是符号链接或 junction。",
      { trustedRoot: value },
    );
  }
  const canonical = await realpath(absolute);
  if (pathKey(canonical) !== pathKey(absolute)) {
    throw screenshotError(
      "SCREENSHOT_TRUSTED_ROOT_INVALID",
      "trustedRoot 的路径链不得经过符号链接、junction 或 reparse point。",
      { trustedRoot: value, canonical },
    );
  }
  return { absolute, canonical };
}

function validatePathEntries(paths, trustedRoot) {
  if (!Array.isArray(paths)) {
    throw screenshotError("SCREENSHOT_PATHS_INVALID", "瞬时截图路径必须是数组。", { paths });
  }
  const entries = [];
  const seen = new Set();
  for (const original of paths) {
    if (
      typeof original !== "string"
      || original.trim().length === 0
      || original.includes("\0")
      || GLOB_PATTERN.test(original)
    ) {
      throw screenshotError(
        "SCREENSHOT_PATH_INVALID",
        "瞬时截图清理不接受空路径、非字符串、NUL 或 glob 表达式。",
        { path: original },
      );
    }
    const absolute = resolve(original);
    if (isOutside(trustedRoot.absolute, absolute)) {
      throw screenshotError(
        "SCREENSHOT_PATH_OUTSIDE_ROOT",
        "瞬时截图必须严格位于显式 trustedRoot 内。",
        { path: original, trustedRoot: trustedRoot.absolute },
      );
    }
    const extension = extname(absolute).toLocaleLowerCase();
    if (!SCREENSHOT_EXTENSIONS.has(extension)) {
      throw screenshotError(
        "SCREENSHOT_EXTENSION_UNSUPPORTED",
        "瞬时截图清理只接受 PNG、WebP 或 JPEG 图片。",
        { path: original, extension },
      );
    }
    const key = pathKey(absolute);
    if (!seen.has(key)) {
      seen.add(key);
      entries.push({ absolute, original });
    }
  }
  return entries;
}

async function safeLstat(filename) {
  try {
    return await lstat(filename);
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") return null;
    throw error;
  }
}

async function assertOrdinaryParent(filename, trustedRoot) {
  const parts = relative(trustedRoot.absolute, filename).split(sep).filter(Boolean);
  let current = trustedRoot.absolute;
  for (const part of parts.slice(0, -1)) {
    current = join(current, part);
    const details = await safeLstat(current);
    if (!details) return false;
    if (details.isSymbolicLink()) {
      throw screenshotError(
        "SCREENSHOT_PATH_REPARSE",
        "瞬时截图路径的父级不得是符号链接、junction 或 reparse point。",
        { path: filename, parent: current },
      );
    }
    if (!details.isDirectory()) {
      throw screenshotError(
        "SCREENSHOT_PARENT_NOT_DIRECTORY",
        "瞬时截图路径的父级必须是普通目录。",
        { path: filename, parent: current },
      );
    }
    const canonical = await realpath(current);
    if (
      pathKey(canonical) !== pathKey(current) ||
      isOutside(trustedRoot.canonical, canonical)
    ) {
      throw screenshotError(
        "SCREENSHOT_PATH_REPARSE",
        "瞬时截图路径的父级不得重定向到其他位置。",
        { path: filename, parent: current },
      );
    }
  }
  return true;
}

async function inspectExplicitFile(filename, trustedRoot) {
  if (!await assertOrdinaryParent(filename, trustedRoot)) return "missing";
  const details = await safeLstat(filename);
  if (!details) return "missing";
  if (details.isSymbolicLink()) {
    throw screenshotError(
      "SCREENSHOT_PATH_REPARSE",
      "瞬时截图路径不得是符号链接、junction 或 reparse point。",
      { path: filename },
    );
  }
  if (!details.isFile()) {
    throw screenshotError(
      "SCREENSHOT_PATH_NOT_FILE",
      "瞬时截图清理只接受明确的普通文件路径。",
      { path: filename },
    );
  }
  const canonical = await realpath(filename);
  if (pathKey(canonical) !== pathKey(filename) || isOutside(trustedRoot.canonical, canonical)) {
    throw screenshotError(
      "SCREENSHOT_PATH_REPARSE",
      "瞬时截图文件不得通过重解析点离开 trustedRoot。",
      { path: filename, canonical },
    );
  }
  return "file";
}

/**
 * 删除 Agent 独占、受信任临时目录中的明确截图文件。
 *
 * 父链与最终文件会在删除前复检，但 Node 的路径检查和 unlink 不是原子操作，
 * 因此调用期间必须确保不受信任进程不能并发替换目标或其父目录。
 */
export async function removeTransientScreenshots(paths, options = {}) {
  const trustedRoot = await validateTrustedRoot(options?.trustedRoot);
  const entries = validatePathEntries(paths, trustedRoot);

  const firstStates = [];
  for (const entry of entries) {
    firstStates.push(await inspectExplicitFile(entry.absolute, trustedRoot));
  }
  const secondStates = [];
  for (const entry of entries) {
    secondStates.push(await inspectExplicitFile(entry.absolute, trustedRoot));
  }
  if (options?.retainApproved === true) return { removed: [], missing: [] };

  const removed = [];
  const missing = [];
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if (firstStates[index] === "missing" || secondStates[index] === "missing") {
      missing.push(entry.original);
      continue;
    }
    try {
      await unlink(entry.absolute);
      removed.push(entry.original);
    } catch (error) {
      if (error?.code !== "ENOENT" && error?.code !== "ENOTDIR") throw error;
      missing.push(entry.original);
    }
  }
  return { removed, missing };
}
