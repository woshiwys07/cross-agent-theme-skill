import { lstat, unlink } from "node:fs/promises";

import { ThemeSkillError } from "./errors.mjs";

const PRIVATE_KEYS = new Set([
  "text",
  "textcontent",
  "innertext",
  "outertext",
  "nodevalue",
  "title",
  "alt",
  "value",
  "values",
  "defaultvalue",
  "placeholder",
  "accessiblename",
  "accessibledescription",
  "arialabel",
  "ariadescription",
  "label",
  "name",
  "href",
  "src",
  "currentsrc",
  "srcset",
  "poster",
  "url",
  "query",
  "search",
  "action",
  "formaction",
  "path",
  "absolutepath",
  "username",
  "displayname",
  "userid",
  "accountid",
  "email",
  "phone",
  "telephone",
  "address",
  "avatar",
  "mediasource",
]);

const PRIVATE_STRING = /^(?:file:\/\/\/|https?:\/\/|[a-z]:[\\/]|\\\\|\/)/i;
const GLOB_PATTERN = /[*?[\]{}]/;
const OMIT = Symbol("omit-private-evidence");

function normalizedKey(key) {
  return key.replace(/[-_]/g, "").toLowerCase();
}

function sanitize(value) {
  if (typeof value === "string" && PRIVATE_STRING.test(value)) return OMIT;
  if (Array.isArray(value)) {
    const result = [];
    for (const child of value) {
      const clean = sanitize(child);
      if (clean !== OMIT) result.push(clean);
    }
    return result;
  }
  if (!value || typeof value !== "object") return value;

  const result = {};
  for (const [key, child] of Object.entries(value)) {
    if (PRIVATE_KEYS.has(normalizedKey(key))) continue;
    const clean = sanitize(child);
    if (clean === OMIT) continue;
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
  const clean = sanitize(value);
  return clean === OMIT ? undefined : clean;
}

function screenshotError(code, message, details) {
  return new ThemeSkillError(code, message, details);
}

async function inspectPath(filename) {
  try {
    const details = await lstat(filename);
    if (!details.isFile()) {
      throw screenshotError(
        "SCREENSHOT_PATH_NOT_FILE",
        "瞬时截图清理只接受明确的文件路径。",
        { path: filename },
      );
    }
    return "file";
  } catch (error) {
    if (error?.code === "ENOENT") return "missing";
    throw error;
  }
}

export async function removeTransientScreenshots(paths, options = {}) {
  if (!Array.isArray(paths)) {
    throw screenshotError(
      "SCREENSHOT_PATHS_INVALID",
      "瞬时截图路径必须是数组。",
      { paths },
    );
  }
  if (options?.retainApproved === true) return { removed: [], missing: [] };

  const filenames = [];
  const seen = new Set();
  for (const filename of paths) {
    if (typeof filename !== "string" || filename.length === 0 || GLOB_PATTERN.test(filename)) {
      throw screenshotError(
        "SCREENSHOT_PATH_INVALID",
        "瞬时截图清理不接受空路径、非字符串或 glob 表达式。",
        { path: filename },
      );
    }
    if (!seen.has(filename)) {
      seen.add(filename);
      filenames.push(filename);
    }
  }

  const states = [];
  for (const filename of filenames) states.push(await inspectPath(filename));

  const removed = [];
  const missing = [];
  for (let index = 0; index < filenames.length; index += 1) {
    const filename = filenames[index];
    if (states[index] === "missing") {
      missing.push(filename);
      continue;
    }
    try {
      await unlink(filename);
      removed.push(filename);
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
      missing.push(filename);
    }
  }
  return { removed, missing };
}
