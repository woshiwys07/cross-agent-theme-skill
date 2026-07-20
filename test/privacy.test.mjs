import assert from "node:assert/strict";
import { lstat, mkdir, mkdtemp, stat, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { removeTransientScreenshots, sanitizeEvidence } from "../src/privacy.mjs";

test("removes text identity form links media queries and absolute paths recursively", () => {
  const evidence = {
    selector: "[data-chat]",
    text: "secret",
    value: "draft",
    title: "private tooltip",
    accessibleName: "Alice",
    accessibleDescription: "Alice's account",
    href: "https://example.com/?token=secret",
    src: "file:///C:/Users/Alice/photo.png",
    currentSrc: "blob:private-media",
    path: "C:\\Users\\Alice\\AppData\\Local",
    email: "alice@example.com",
    phone: "+86 13800000000",
    children: [
      { role: "textbox", textContent: "hello", nodeValue: "draft", ariaLabel: "Private input" },
      { role: "img", mediaSource: "blob:private", displayName: "Alice" },
    ],
  };

  assert.deepEqual(sanitizeEvidence(evidence), {
    selector: "[data-chat]",
    children: [{ role: "textbox" }, { role: "img" }],
  });
  assert.equal(evidence.text, "secret");
  assert.equal(evidence.children[0].textContent, "hello");
});

test("removes sensitive string values from nested objects and arrays without mutating input", () => {
  const evidence = {
    safe: "button",
    nested: {
      route: "https://example.com/private",
      local: "/Users/alice/private.png",
      nodes: ["safe-token", "C:\\Users\\alice\\shot.png", { role: "button", name: "Alice" }],
    },
  };
  const before = structuredClone(evidence);

  assert.deepEqual(sanitizeEvidence(evidence), {
    safe: "button",
    nested: { nodes: ["safe-token", { role: "button" }] },
  });
  assert.deepEqual(evidence, before);
});

test("keeps JSON scalar structure when it is not sensitive", () => {
  assert.deepEqual(sanitizeEvidence([null, true, 3, "relative-token"]), [null, true, 3, "relative-token"]);
});

test("deletes only explicit transient screenshot files and de-duplicates paths", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-evidence-"));
  try {
    const first = join(root, "first.png");
    const second = join(root, "second.png");
    const missing = join(root, "missing.png");
    await writeFile(first, "x");
    await writeFile(second, "x");

    const result = await removeTransientScreenshots([first, first, missing]);
    assert.deepEqual(result, { removed: [first], missing: [missing] });
    await assert.rejects(() => stat(first), { code: "ENOENT" });
    assert.equal((await stat(second)).isFile(), true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("retains screenshots only when approval is the boolean true", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-evidence-"));
  try {
    const approved = join(root, "approved.png");
    const truthy = join(root, "truthy.png");
    await writeFile(approved, "x");
    await writeFile(truthy, "x");

    assert.deepEqual(
      await removeTransientScreenshots([approved], { retainApproved: true }),
      { removed: [], missing: [] },
    );
    assert.equal((await stat(approved)).isFile(), true);

    await removeTransientScreenshots([truthy], { retainApproved: "true" });
    await assert.rejects(() => stat(truthy), { code: "ENOENT" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects directories and glob-like paths before deleting any file", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-evidence-"));
  try {
    const screenshot = join(root, "first.png");
    const directory = join(root, "nested");
    await writeFile(screenshot, "x");
    await mkdir(directory);

    await assert.rejects(
      () => removeTransientScreenshots([screenshot, directory]),
      (error) => error?.code === "SCREENSHOT_PATH_NOT_FILE",
    );
    assert.equal((await stat(screenshot)).isFile(), true);

    await assert.rejects(
      () => removeTransientScreenshots([join(root, "*.png")]),
      (error) => error?.code === "SCREENSHOT_PATH_INVALID",
    );
    assert.equal((await lstat(directory)).isDirectory(), true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects invalid path lists before filesystem mutation", async () => {
  await assert.rejects(
    () => removeTransientScreenshots("screenshot.png"),
    (error) => error?.code === "SCREENSHOT_PATHS_INVALID",
  );
  await assert.rejects(
    () => removeTransientScreenshots([""]),
    (error) => error?.code === "SCREENSHOT_PATH_INVALID",
  );
});
