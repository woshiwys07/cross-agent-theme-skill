import { lstat, realpath, unlink } from "node:fs/promises";
import { join, parse, resolve, sep } from "node:path";

import { ThemeSkillError } from "./errors.mjs";

const SAFE_STRING_KEYS = new Set([
  "selector", "role", "tagname", "nodename", "type", "inputtype", "classname",
  "display", "position", "overflow", "overflowx", "overflowy", "visibility",
  "pointerevents", "flexdirection", "alignitems", "justifycontent",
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

const PRIVATE_URI = /^(?:https?|file|blob|data|ftp|ftps|mailto|ws|wss):/i;
const ABSOLUTE_PATH = /^(?:[a-z]:[\\/]|\\\\|\/)/i;
const GLOB_PATTERN = /[*?[\]{}]/;

function normalizedKey(key) {
  return key.replace(/[-_]/g, "").toLowerCase();
}

function isSafeString(value) {
  const candidate = value.trimStart();
  return !PRIVATE_URI.test(candidate) && !ABSOLUTE_PATH.test(candidate);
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
    if (SAFE_STRING_KEYS.has(normalized) && typeof child === "string" && isSafeString(child)) {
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

function validatePathEntries(paths) {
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

async function assertOrdinaryParent(filename) {
  const root = parse(filename).root;
  const parts = filename.slice(root.length).split(sep).filter(Boolean);
  let current = root;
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
    if (pathKey(canonical) !== pathKey(current)) {
      throw screenshotError(
        "SCREENSHOT_PATH_REPARSE",
        "瞬时截图路径的父级不得重定向到其他位置。",
        { path: filename, parent: current },
      );
    }
  }
  return true;
}

async function inspectExplicitFile(filename) {
  if (!await assertOrdinaryParent(filename)) return "missing";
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
  return "file";
}

export async function removeTransientScreenshots(paths, options = {}) {
  const entries = validatePathEntries(paths);
  if (options?.retainApproved === true) return { removed: [], missing: [] };

  const states = [];
  for (const entry of entries) states.push(await inspectExplicitFile(entry.absolute));

  const removed = [];
  const missing = [];
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if (states[index] === "missing" || await inspectExplicitFile(entry.absolute) === "missing") {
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
