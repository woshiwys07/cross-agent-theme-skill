import assert from "node:assert/strict";
import { lstat, mkdir, mkdtemp, stat, symlink, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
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
    content: "private chat text",
    userEmail: "alice@example.com",
    phoneNumber: "+86 13800000000",
    fullName: "Alice Example",
    children: [
      "private chat text",
      { role: "button", content: "private label", userEmail: "alice@example.com" },
      { selector: ".safe", href: "  https://example.com/private" },
      { selector: ".safe", src: "file://server/private.png" },
      { selector: ".safe", media: "blob:private" },
      { selector: ".safe", payload: "data:text/plain,private" },
      { selector: ".safe", download: "ftp://example.com/private" },
    ],
    layout: { width: 100, height: 40, visible: true, debug: "private" },
  };
  const before = structuredClone(evidence);

  assert.deepEqual(sanitizeEvidence(evidence), {
    children: [
      { role: "button" },
      {},
      {},
      {},
      {},
      {},
    ],
    layout: { width: 100, height: 40, visible: true },
  });
  assert.deepEqual(evidence, before);
});

test("keeps only explicitly safe structural scalar fields", () => {
  assert.deepEqual(sanitizeEvidence({
    selector: ".panel:hover",
    role: "dialog",
    tagName: "SECTION",
    width: 320,
    hidden: false,
    arbitraryText: "private",
    arbitraryNumber: 13800000000,
    arbitraryBoolean: true,
  }), {
    role: "dialog",
    tagName: "SECTION",
    width: 320,
    hidden: false,
  });
  assert.deepEqual(sanitizeEvidence([null, true, 3, "relative-token", { role: "button" }]), [
    { role: "button" },
  ]);
});

test("validates safe string fields by their field semantics", () => {
  assert.deepEqual(sanitizeEvidence({
    selector: "[data-node][href=\"https://example.com/private\"]",
    className: "panel alice@example.com",
    role: "Alice private role",
    display: "C:\\Users\\Alice\\private",
    position: "/home/alice/private",
    tagName: "private-chat-Alice",
    nodeName: "file://server/private",
    inputType: "Alice's draft",
    children: [
      { selector: "[data-chat]", role: "textbox" },
      { selector: "#alice" },
      { selector: ".alice@example.com" },
      { display: "flex", position: "absolute", overflow: "auto" },
      { tagName: "DIV", nodeName: "SVG", inputType: "search" },
    ],
  }), {
    children: [
      { selector: "[data-chat]", role: "textbox" },
      {},
      {},
      { display: "flex", position: "absolute", overflow: "auto" },
      { tagName: "DIV", nodeName: "SVG", inputType: "search" },
    ],
  });
});

test("deletes only explicit transient screenshot files and de-duplicates paths", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-evidence-"));
  try {
    const first = join(root, "first.png");
    const second = join(root, "second.png");
    const missing = join(root, "missing.png");
    await writeFile(first, "x");
    await writeFile(second, "x");

    const result = await removeTransientScreenshots([first, first, missing], { trustedRoot: root });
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
      await removeTransientScreenshots([approved], { trustedRoot: root, retainApproved: true }),
      { removed: [], missing: [] },
    );
    assert.equal((await stat(approved)).isFile(), true);

    await removeTransientScreenshots([truthy], { trustedRoot: root, retainApproved: "true" });
    await assert.rejects(() => stat(truthy), { code: "ENOENT" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects directories and glob-like paths before deleting any file", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-evidence-"));
  try {
    const screenshot = join(root, "first.png");
    const directory = join(root, "nested.png");
    await writeFile(screenshot, "x");
    await mkdir(directory);

    await assert.rejects(
      () => removeTransientScreenshots([screenshot, directory], { trustedRoot: root }),
      (error) => error?.code === "SCREENSHOT_PATH_NOT_FILE",
    );
    assert.equal((await stat(screenshot)).isFile(), true);

    await assert.rejects(
      () => removeTransientScreenshots([join(root, "*.png")], { trustedRoot: root }),
      (error) => error?.code === "SCREENSHOT_PATH_INVALID",
    );
    assert.equal((await lstat(directory)).isDirectory(), true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects a symlink or junction parent without deleting its external target", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-evidence-root-"));
  const outside = await mkdtemp(join(tmpdir(), "theme-evidence-outside-"));
  try {
    const victim = join(outside, "victim.png");
    const redirected = join(root, "redirected");
    await writeFile(victim, "do-not-delete");
    await symlink(outside, redirected, process.platform === "win32" ? "junction" : "dir");

    await assert.rejects(
      () => removeTransientScreenshots([join(redirected, "victim.png")], { trustedRoot: root }),
      (error) => error?.code === "SCREENSHOT_PATH_REPARSE",
    );
    assert.equal((await stat(victim)).isFile(), true);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("validates path safety before honoring retention approval", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-evidence-"));
  const outside = await mkdtemp(join(tmpdir(), "theme-evidence-outside-"));
  try {
    const external = join(outside, "external.png");
    await writeFile(external, "x");
    await assert.rejects(
      () => removeTransientScreenshots(["*.png"], { trustedRoot: root, retainApproved: true }),
      (error) => error?.code === "SCREENSHOT_PATH_INVALID",
    );
    await assert.rejects(
      () => removeTransientScreenshots([external], { trustedRoot: root, retainApproved: true }),
      (error) => error?.code === "SCREENSHOT_PATH_OUTSIDE_ROOT",
    );
    assert.equal((await stat(external)).isFile(), true);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("de-duplicates equivalent paths using platform path rules and preserves the first spelling", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-evidence-"));
  try {
    const screenshot = join(root, "same.png");
    const equivalent = `${root}${sep}.${sep}same.png`;
    await writeFile(screenshot, "x");
    const result = await removeTransientScreenshots([screenshot, equivalent], { trustedRoot: root });
    assert.deepEqual(result, { removed: [screenshot], missing: [] });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects invalid path lists before filesystem mutation", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-evidence-"));
  try {
  await assert.rejects(
    () => removeTransientScreenshots("screenshot.png", { trustedRoot: root }),
    (error) => error?.code === "SCREENSHOT_PATHS_INVALID",
  );
  await assert.rejects(
    () => removeTransientScreenshots([""], { trustedRoot: root }),
    (error) => error?.code === "SCREENSHOT_PATH_INVALID",
  );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("requires an explicit ordinary trusted root", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-evidence-"));
  try {
    const screenshot = join(root, "first.png");
    await writeFile(screenshot, "x");
    await assert.rejects(
      () => removeTransientScreenshots([screenshot]),
      (error) => error?.code === "SCREENSHOT_TRUSTED_ROOT_REQUIRED",
    );
    assert.equal((await stat(screenshot)).isFile(), true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects external files root paths and wrong extensions with zero partial deletion", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-evidence-root-"));
  const outside = await mkdtemp(join(tmpdir(), "theme-evidence-outside-"));
  try {
    const screenshot = join(root, "first.png");
    const source = join(outside, "source.png");
    const receipt = join(root, "receipt.json");
    await writeFile(screenshot, "screenshot");
    await writeFile(source, "source");
    await writeFile(receipt, "receipt");

    await assert.rejects(
      () => removeTransientScreenshots([screenshot, source], { trustedRoot: root }),
      (error) => error?.code === "SCREENSHOT_PATH_OUTSIDE_ROOT",
    );
    assert.equal((await stat(screenshot)).isFile(), true);
    assert.equal((await stat(source)).isFile(), true);

    await assert.rejects(
      () => removeTransientScreenshots([screenshot, receipt], { trustedRoot: root }),
      (error) => error?.code === "SCREENSHOT_EXTENSION_UNSUPPORTED",
    );
    assert.equal((await stat(screenshot)).isFile(), true);
    assert.equal((await stat(receipt)).isFile(), true);

    await assert.rejects(
      () => removeTransientScreenshots([root], { trustedRoot: root }),
      (error) => ["SCREENSHOT_PATH_OUTSIDE_ROOT", "SCREENSHOT_EXTENSION_UNSUPPORTED"].includes(error?.code),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});
