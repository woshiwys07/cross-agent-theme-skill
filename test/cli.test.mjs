import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { runCli } from "../src/cli.mjs";
import { createOperationStore } from "../src/receipts.mjs";

const presetIds = ["aurora", "cyber", "galaxy", "neon", "sakura", "summer"];

function testDependencies() {
  const operation = {
    id: "op-1",
    directory: "D:\\runtime\\op-1",
    receiptPath: "D:\\runtime\\op-1\\receipt.json",
    logPath: "D:\\runtime\\op-1\\operation.jsonl",
  };
  return {
    listPresets: async () => presetIds,
    loadPreset: async (id) => ({ id, displayName: id, mode: "light" }),
    loadRegistry: async () => ({ software: [] }),
    resolveSoftware: () => ({
      softwareId: "workbuddy",
      providerBindings: [{ provider: "codedrobe", providerAppId: "workbuddy" }],
    }),
    createThemeBrief: async () => ({
      id: "sakura",
      displayName: "樱花",
      mode: "light",
      colors: {},
      source: { type: "preset" },
    }),
    createWorkBuddyThemeProject: async () => ({
      projectDir: "D:\\theme\\sakura",
      manifestPath: "D:\\theme\\sakura\\theme.json",
      cssPath: "D:\\theme\\sakura\\workbuddy.css",
    }),
    provider: {
      id: "codedrobe",
      version: "0.6.1",
      discover: async () => ({ provider: "codedrobe", data: { port: 9336 } }),
      inspect: async () => ({ provider: "codedrobe", data: { probe: [] } }),
      prepare: async () => ({
        provider: "codedrobe",
        data: { output: "D:\\theme\\sakura\\sakura.codedrobe-theme" },
      }),
      apply: async () => ({ provider: "codedrobe", data: { port: 9336 }, raw: {} }),
      verify: async () => ({ provider: "codedrobe", data: { targets: [] }, raw: {} }),
      restore: async () => ({ provider: "codedrobe", data: { renderer: { restored: true } }, raw: {} }),
    },
    createOperationStore: () => ({
      start: async () => operation,
      appendLog: async () => {},
      complete: async (_operation, updates) => ({ ...updates, operationId: "op-1" }),
      writeWindowsEntries: async () => ({
        enable: "D:\\runtime\\op-1\\enable.cmd",
        restore: "D:\\runtime\\op-1\\restore.cmd",
      }),
    }),
    readReceipt: async () => ({
      appId: "workbuddy",
      port: 9336,
      themeFile: "D:\\theme\\sakura\\sakura.codedrobe-theme",
    }),
    runtimeRoot: "D:\\runtime",
  };
}

test("presets is deterministic JSON data", async () => {
  const result = await runCli(["presets", "--json"], testDependencies());

  assert.equal(result.exitCode, 0);
  assert.deepEqual(
    result.value.map((item) => item.id),
    presetIds,
  );
});

test("apply refuses restart without approval", async () => {
  const result = await runCli(
    [
      "apply",
      "--software",
      "workbuddy",
      "--theme",
      "x.codedrobe-theme",
      "--restart-existing",
      "--json",
    ],
    testDependencies(),
  );

  assert.equal(result.exitCode, 2);
  assert.equal(result.value.error.code, "APPROVAL_REQUIRED");
});

test("rejects unknown flags instead of silently ignoring them", async () => {
  const result = await runCli(
    ["presets", "--mystery", "value", "--json"],
    testDependencies(),
  );

  assert.equal(result.exitCode, 2);
  assert.equal(result.value.error.code, "CLI_UNKNOWN_FLAG");
});

test("discovers a registry target through the selected Provider", async () => {
  const result = await runCli(
    ["discover", "--software", "workbuddy", "--json"],
    testDependencies(),
  );

  assert.equal(result.exitCode, 0);
  assert.equal(result.value.provider, "codedrobe");
  assert.equal(result.value.data.port, 9336);
});

test("prepares a Provider-native theme package", async () => {
  const result = await runCli(
    [
      "prepare",
      "--software",
      "workbuddy",
      "--preset",
      "sakura",
      "--output",
      "D:\\theme\\sakura",
      "--json",
    ],
    testDependencies(),
  );

  assert.equal(result.exitCode, 0);
  assert.match(result.value.themeFile, /sakura\.codedrobe-theme$/);
});

test("rejects a preset combined with a description", async () => {
  const result = await runCli(
    [
      "prepare",
      "--software", "workbuddy",
      "--preset", "sakura",
      "--description", "soft pink blossoms",
      "--output", "D:\\theme\\sakura",
      "--json",
    ],
    testDependencies(),
  );

  assert.equal(result.exitCode, 2);
  assert.equal(result.value.error.code, "THEME_SOURCE_CONFLICT");
});

test("passes image and description source inputs through unchanged", async () => {
  const dependencies = testDependencies();
  const inputs = [];
  dependencies.createThemeBrief = async (input) => {
    inputs.push(input);
    return {
      id: "sakura",
      displayName: "樱花",
      mode: "light",
      colors: {},
      source: { type: "image" },
    };
  };

  const commands = [
    ["--image", "D:\\art\\hero.png"],
    ["--description", "soft pink blossoms"],
    ["--image", "D:\\art\\hero.png", "--description", "soft pink blossoms"],
  ];
  for (const flags of commands) {
    const result = await runCli(
      ["prepare", "--software", "workbuddy", ...flags, "--output", "D:\\theme\\sakura", "--json"],
      dependencies,
    );
    assert.equal(result.exitCode, 0);
  }

  assert.deepEqual(inputs, [
    { imagePath: "D:\\art\\hero.png" },
    { description: "soft pink blossoms" },
    { imagePath: "D:\\art\\hero.png", description: "soft pink blossoms" },
  ]);
});

test("prepares a preset with a separate local hero image", async () => {
  const dependencies = testDependencies();
  let briefInput = null;
  let projectInput = null;
  const brief = {
    id: "sakura",
    displayName: "樱花",
    mode: "light",
    colors: {},
    source: { type: "preset" },
  };
  dependencies.createThemeBrief = async (input) => {
    briefInput = input;
    return brief;
  };
  dependencies.createWorkBuddyThemeProject = async (input) => {
    projectInput = input;
    return {
      projectDir: "D:\\theme\\sakura",
      manifestPath: "D:\\theme\\sakura\\theme.json",
      cssPath: "D:\\theme\\sakura\\workbuddy.css",
    };
  };

  const result = await runCli(
    [
      "prepare",
      "--software", "workbuddy",
      "--preset", "sakura",
      "--image", "D:\\art\\hero.png",
      "--output", "D:\\theme\\sakura",
      "--json",
    ],
    dependencies,
  );

  assert.equal(result.exitCode, 0);
  assert.deepEqual(briefInput, { preset: "sakura" });
  assert.equal(projectInput.brief, brief);
  assert.equal(projectInput.heroImage, "D:\\art\\hero.png");
});

test("forwards a separate texture image without changing the theme source", async () => {
  const dependencies = testDependencies();
  let briefInput = null;
  let projectInput = null;
  dependencies.createThemeBrief = async (input) => {
    briefInput = input;
    return {
      id: "sakura",
      displayName: "樱花",
      mode: "light",
      colors: {},
      source: { type: "preset" },
    };
  };
  dependencies.createWorkBuddyThemeProject = async (input) => {
    projectInput = input;
    return {
      projectDir: "D:\\theme\\sakura",
      manifestPath: "D:\\theme\\sakura\\theme.json",
      cssPath: "D:\\theme\\sakura\\workbuddy.css",
    };
  };

  const result = await runCli(
    [
      "prepare", "--software", "workbuddy", "--preset", "sakura",
      "--texture", "D:\\art\\texture.png",
      "--output", "D:\\theme\\sakura", "--json",
    ],
    dependencies,
  );

  assert.equal(result.exitCode, 0);
  assert.deepEqual(briefInput, { preset: "sakura" });
  assert.equal(projectInput.textureImage, "D:\\art\\texture.png");
  assert.equal(projectInput.heroImage, null);
});

test("apply creates a receipt and verifies after Provider mutation", async () => {
  const dependencies = testDependencies();
  let startInput = null;
  const store = dependencies.createOperationStore();
  dependencies.createOperationStore = () => ({
    ...store,
    start: async (input) => {
      startInput = input;
      return store.start(input);
    },
  });
  const result = await runCli(
    [
      "apply",
      "--software",
      "workbuddy",
      "--theme",
      "D:\\theme\\sakura\\sakura.codedrobe-theme",
      "--port",
      "9336",
      "--app-path",
      "E:\\workbuddy\\WorkBuddy.exe",
      "--json",
    ],
    dependencies,
  );

  assert.equal(result.exitCode, 0);
  assert.equal(result.value.status, "applied");
  assert.match(result.value.receiptPath, /receipt\.json$/);
  assert.match(result.value.entrypoints.restore, /restore\.cmd$/);
  assert.equal(startInput.appPath, "E:\\workbuddy\\WorkBuddy.exe");
});

test("restore reports Provider restore failure instead of returning success", async () => {
  const dependencies = testDependencies();
  dependencies.provider.restore = async () => {
    const error = new Error("renderer restore failed");
    error.code = "PROVIDER_RESTORE_FAILED";
    throw error;
  };

  const result = await runCli(
    ["restore", "--receipt", "D:\\runtime\\op-1\\receipt.json", "--json"],
    dependencies,
  );

  assert.equal(result.exitCode, 1);
  assert.equal(result.value.error.code, "PROVIDER_RESTORE_FAILED");
});

test("apply creates the restore entry before Provider mutation", async () => {
  const dependencies = testDependencies();
  const calls = [];
  const originalStore = dependencies.createOperationStore();
  dependencies.createOperationStore = () => ({
    ...originalStore,
    writeWindowsEntries: async (operation) => {
      calls.push("write-entrypoints");
      return originalStore.writeWindowsEntries(operation);
    },
  });
  dependencies.provider.apply = async () => {
    calls.push("provider-apply");
    return { provider: "codedrobe", data: { port: 9336 }, raw: {} };
  };

  const result = await runCli(
    [
      "apply",
      "--software",
      "workbuddy",
      "--theme",
      "D:\\theme\\sakura\\sakura.codedrobe-theme",
      "--port",
      "9336",
      "--json",
    ],
    dependencies,
  );

  assert.equal(result.exitCode, 0);
  assert.equal(calls[0], "write-entrypoints");
  assert.equal(calls[1], "provider-apply");
});

test("restore can resolve target and port from a receipt", async () => {
  const result = await runCli(
    ["restore", "--receipt", "D:\\runtime\\op-1\\receipt.json", "--json"],
    testDependencies(),
  );

  assert.equal(result.exitCode, 0);
  assert.equal(result.value.data.renderer.restored, true);
});

test("restore writes started and completed operation log events", async () => {
  const runtimeRoot = await mkdtemp(join(tmpdir(), "theme-cli-restore-"));
  try {
    const dependencies = testDependencies();
    dependencies.runtimeRoot = runtimeRoot;
    dependencies.createOperationStore = createOperationStore;

    const result = await runCli(
      ["restore", "--software", "workbuddy", "--port", "9336", "--json"],
      dependencies,
    );

    assert.equal(result.exitCode, 0);
    const receipt = JSON.parse(await readFile(result.value.receiptPath, "utf8"));
    const entries = (await readFile(receipt.logPath, "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.deepEqual(
      entries.map((entry) => entry.event),
      ["restore-started", "restore-completed"],
    );
    assert.deepEqual(entries[1].result, { renderer: { restored: true } });
  } finally {
    await rm(runtimeRoot, { recursive: true, force: true });
  }
});

test("restore records a failed receipt when Provider restore fails", async () => {
  const runtimeRoot = await mkdtemp(join(tmpdir(), "theme-cli-restore-failure-"));
  try {
    const dependencies = testDependencies();
    dependencies.runtimeRoot = runtimeRoot;
    dependencies.createOperationStore = createOperationStore;
    dependencies.provider.restore = async () => {
      const error = new Error("renderer restore failed");
      error.code = "PROVIDER_RESTORE_FAILED";
      throw error;
    };

    const result = await runCli(
      ["restore", "--software", "workbuddy", "--port", "9336", "--json"],
      dependencies,
    );

    assert.equal(result.exitCode, 1);
    const [operationId] = await readdir(join(runtimeRoot, "operations"));
    const receipt = JSON.parse(
      await readFile(join(runtimeRoot, "operations", operationId, "receipt.json"), "utf8"),
    );
    const entries = (await readFile(receipt.logPath, "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.equal(receipt.status, "restore-failed");
    assert.deepEqual(entries.map((entry) => entry.event), ["restore-started", "restore-failed"]);
  } finally {
    await rm(runtimeRoot, { recursive: true, force: true });
  }
});

test("the platform-independent script emits machine-readable JSON", () => {
  const result = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("../scripts/theme.mjs", import.meta.url)), "presets", "--json"],
    { encoding: "utf8" },
  );

  assert.equal(result.status, 0, result.stderr);
  const value = JSON.parse(result.stdout);
  assert.equal(value[0].id, "aurora");
});
