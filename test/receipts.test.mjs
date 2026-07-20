import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { createOperationStore } from "../src/receipts.mjs";

test("writes an atomic receipt and safe enable/restore entries", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme receipts "));
  const themeFile = join(root, "theme package.codedrobe-theme");
  try {
    await writeFile(themeFile, "theme-data", "utf8");
    const store = createOperationStore(root, {
      nodePath: "C:\\Program Files\\nodejs\\node.exe",
      scriptPath: join(root, "theme skill", "scripts", "theme.mjs"),
    });
    const operation = await store.start({
      appId: "workbuddy",
      provider: "codedrobe",
      providerVersion: "0.6.1",
      port: 9336,
      appPath: "E:\\workbuddy\\WorkBuddy.exe",
      themeFile,
    });
    await store.appendLog(operation, { event: "test" });
    const receipt = await store.complete(operation, { status: "applied" });
    const entries = await store.writeWindowsEntries(operation);
    const enable = await readFile(entries.enable, "utf8");
    const restore = await readFile(entries.restore, "utf8");

    assert.equal(receipt.status, "applied");
    assert.match(receipt.themeSha256, /^[0-9a-f]{64}$/);
    assert.match(enable, /theme\.mjs" apply --software "workbuddy" --theme/);
    assert.match(restore, /theme\.mjs" restore --receipt/);
    assert.match(enable, /%~dp0/);
    assert.match(restore, /%~dp0receipt\.json/);
    assert.match(enable, /Test-NetConnection 127\.0\.0\.1 -Port 9336/i);
    assert.match(enable, /choice \/C YN/i);
    assert.match(enable, /--app-path "E:\\workbuddy\\WorkBuddy\.exe"/i);
    assert.match(enable, /--restart-existing --approve-restart/i);
    assert.match(enable, /Save unsent drafts before continuing/i);
    assert.match(`${enable}\n${restore}`, /exit \/b %EXIT_CODE%/i);
    assert.doesNotMatch(`${enable}\n${restore}`, /taskkill|del\s|rmdir/i);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("does not reuse an operation directory", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-receipts-"));
  try {
    const store = createOperationStore(root);
    const first = await store.start({ appId: "workbuddy", themeFile: null });
    const second = await store.start({ appId: "workbuddy", themeFile: null });

    assert.notEqual(first.id, second.id);
    assert.notEqual(first.directory, second.directory);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("creates the operation store root on first use", async () => {
  const parent = await mkdtemp(join(tmpdir(), "theme-receipts-parent-"));
  const root = join(parent, "missing", "operations");
  try {
    const store = createOperationStore(root);
    const operation = await store.start({ appId: "workbuddy", themeFile: null });

    assert.equal(JSON.parse(await readFile(operation.receiptPath, "utf8")).status, "pending");
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("persists Trae isolation and Provider restore state in the receipt", async () => {
  const root = await mkdtemp(join(tmpdir(), "trae-receipts-"));
  const themeFile = join(root, "sakura.vsix");
  try {
    await writeFile(themeFile, "vsix", "utf8");
    const store = createOperationStore(root);
    const operation = await store.start({
      appId: "trae-solo-cn",
      provider: "trae-vsix",
      providerVersion: "3.9.2",
      appPath: "C:\\Trae\\TRAE SOLO CN.exe",
      themeFile,
      userDataDir: join(root, "user-data"),
      extensionsDir: join(root, "extensions"),
    });
    const providerState = {
      extensionId: "cross-agent-theme.cross-agent-theme-sakura",
      originalColorTheme: "Dark",
    };
    await store.complete(operation, { status: "applied", providerState });
    const receipt = await store.read(operation.receiptPath);

    assert.equal(receipt.provider, "trae-vsix");
    assert.equal(receipt.userDataDir, join(root, "user-data"));
    assert.equal(receipt.extensionsDir, join(root, "extensions"));
    assert.deepEqual(receipt.providerState, providerState);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("writes Trae enable entry with the same isolated directories", async () => {
  const root = await mkdtemp(join(tmpdir(), "trae-entrypoints-"));
  const themeFile = join(root, "sakura.vsix");
  try {
    await writeFile(themeFile, "vsix", "utf8");
    const store = createOperationStore(root, {
      nodePath: "C:\\Program Files\\nodejs\\node.exe",
      scriptPath: join(root, "theme-skill", "scripts", "theme.mjs"),
    });
    const operation = await store.start({
      appId: "trae-solo-cn",
      provider: "trae-vsix",
      providerVersion: "3.9.2",
      appPath: "C:\\Trae\\TRAE SOLO CN.exe",
      themeFile,
      userDataDir: join(root, "user-data"),
      extensionsDir: join(root, "extensions"),
    });
    const entries = await store.writeWindowsEntries(operation);
    const enable = await readFile(entries.enable, "utf8");

    assert.match(enable, /--software "trae-solo-cn"/);
    assert.match(enable, /--app-path "C:\\Trae\\TRAE SOLO CN\.exe"/);
    assert.match(enable, /--user-data-dir /);
    assert.match(enable, /--extensions-dir /);
    assert.doesNotMatch(enable, /Test-NetConnection|restart-existing|WorkBuddy/i);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
