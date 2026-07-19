import assert from "node:assert/strict";
import test from "node:test";

import { createCodeDrobeProvider } from "../src/providers/codedrobe.mjs";

function fakeCore(calls) {
  const adapter = { id: "workbuddy", displayName: "Tencent WorkBuddy" };
  const record = (name, value) => async (options) => {
    calls.push({ name, options });
    return value;
  };
  return {
    VERSION: "0.6.1",
    getAdapter(id) {
      calls.push({ name: "getAdapter", id });
      return adapter;
    },
    discoverApp: record("discoverApp", null),
    findRunningPids: record("findRunningPids", [42, 84]),
    resolveDebugPort: record("resolveDebugPort", 9336),
    readThemePackage: record("readThemePackage", {
      format: "codedrobe-theme",
      theme: { id: "sakura", displayName: "樱花", version: "1.0.0" },
      targets: { workbuddy: { css: ":root{}" } },
    }),
    resolveThemeTarget(bundle, appId) {
      calls.push({ name: "resolveThemeTarget", bundle, appId });
      return { theme: bundle.theme, css: bundle.targets[appId].css, options: {} };
    },
    writeThemePackage: record("writeThemePackage", {
      output: "sakura.codedrobe-theme",
      bundle: { format: "codedrobe-theme" },
    }),
    probeApp: record("probeApp", [{ targetId: "page", result: { compatible: true } }]),
    snapshotDom: record("snapshotDom", [{ targetId: "page", result: { schemaVersion: 1 } }]),
    applySkin: record("applySkin", { action: "apply", appId: "workbuddy" }),
    verifyTheme: record("verifyTheme", [{ targetId: "page", result: { pass: true } }]),
    captureScreenshot: record("captureScreenshot", "result.png"),
    restoreSkin: record("restoreSkin", {
      action: "restore",
      appId: "workbuddy",
      renderer: { restored: true, targets: [] },
    }),
  };
}

test("keeps installation and running-process discovery separate", async () => {
  const calls = [];
  const provider = createCodeDrobeProvider(fakeCore(calls));

  const result = await provider.discover({ appId: "workbuddy", platform: "win32" });

  assert.equal(result.data.installation, null);
  assert.deepEqual(result.data.runningPids, [42, 84]);
  assert.equal(result.data.port, 9336);
  assert.deepEqual(result.data.warnings, ["INSTALL_PATH_NOT_FOUND"]);
});

test("does not restart an existing app without approval", async () => {
  const calls = [];
  const provider = createCodeDrobeProvider(fakeCore(calls));

  await assert.rejects(
    provider.apply({
      appId: "workbuddy",
      themeFile: "x.codedrobe-theme",
      restartExisting: true,
      approval: {},
    }),
    { code: "APPROVAL_REQUIRED" },
  );
  assert.equal(calls.length, 0);
});

test("packages a source manifest through CodeDrobe", async () => {
  const calls = [];
  const provider = createCodeDrobeProvider(fakeCore(calls));

  const result = await provider.prepare({
    manifestPath: "theme.json",
    outputFile: "sakura.codedrobe-theme",
  });

  assert.equal(result.data.output, "sakura.codedrobe-theme");
  assert.equal(calls.at(-1).name, "writeThemePackage");
});

test("restore is delegated to CodeDrobe", async () => {
  const calls = [];
  const provider = createCodeDrobeProvider(fakeCore(calls));

  const result = await provider.restore({ appId: "workbuddy", port: 9336 });

  assert.equal(result.raw.action, "restore");
  assert.equal(calls.at(-1).name, "restoreSkin");
});

test("restore rejects a renderer failure instead of reporting success", async () => {
  const calls = [];
  const core = fakeCore(calls);
  core.restoreSkin = async (options) => {
    calls.push({ name: "restoreSkin", options });
    return {
      action: "restore",
      appId: "workbuddy",
      renderer: { restored: false, message: "CDP endpoint unavailable" },
    };
  };
  const provider = createCodeDrobeProvider(core);

  await assert.rejects(
    provider.restore({ appId: "workbuddy", port: 9336 }),
    { code: "PROVIDER_RESTORE_FAILED" },
  );
});
