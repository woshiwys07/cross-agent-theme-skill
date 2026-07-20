import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { access, copyFile, link, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { runCli } from "../src/cli.mjs";
import { validateContract } from "../src/contracts.mjs";
import { ThemeSkillError } from "../src/errors.mjs";
import * as referenceAssets from "../src/reference-assets.mjs";
import { createOperationStore } from "../src/receipts.mjs";
import { createThemeBrief } from "../src/theme-brief.mjs";
import { resolveThemePackAssets } from "../src/theme-library.mjs";
import { createWorkBuddyThemeProject } from "../src/theme-project.mjs";
import { createTraeWorkThemeProject } from "../src/traework-theme-project.mjs";

const presetIds = ["aurora", "cyber", "galaxy", "neon", "sakura", "summer"];

function validReferenceBrief(imagePath) {
  return {
    schemaVersion: 1,
    id: "reference",
    displayName: "Reference",
    description: "Locally regenerated reference theme",
    version: "1.0.0",
    mode: "light",
    keywords: [],
    colors: {
      background: "#FFF8FA", surface: "#FFFDFE", surfaceStrong: "#FFFFFF",
      sidebar: "#F9EAF0", text: "#35272D", muted: "#745D67", accent: "#C14773",
      accentSoft: "#F5D7E2", border: "#E4B5C6", shadow: "#4B263226",
    },
    appearance: {
      fontFamily: "system-ui", radius: 16, surfaceOpacity: 0.86, blur: 18,
      motion: "reduced-safe",
    },
    assets: { hero: null, texture: null, preview: null },
    contrast: { text: 14.01, muted: 5.92, control: 4.69, focus: 4.69 },
    source: {
      type: "image", imagePath, palette: ["#C14773"], regenerationRequired: true,
    },
    license: { spdx: "NOASSERTION", redistribution: false },
  };
}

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
    resolveThemePackAssets: async () => null,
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

async function runReferencePrepare({ reference, hero, texture }) {
  const dependencies = testDependencies();
  let projectCalls = 0;
  let projectInput = null;
  dependencies.createThemeBrief = async () => validReferenceBrief(reference);
  dependencies.createWorkBuddyThemeProject = async (input) => {
    projectCalls += 1;
    projectInput = input;
    return {
      projectDir: join(reference, "..", "output"),
      manifestPath: join(reference, "..", "output", "theme.json"),
      cssPath: join(reference, "..", "output", "theme.css"),
    };
  };
  const args = [
    "prepare", "--software", "workbuddy", "--image", reference,
    "--hero-image", hero, "--output", join(reference, "..", "output"), "--json",
  ];
  if (texture) args.splice(-3, 0, "--texture", texture);
  return { result: await runCli(args, dependencies), projectCalls, projectInput };
}

function traeTestDependencies() {
  const dependencies = testDependencies();
  const calls = [];
  const restoreState = {
    appId: "trae-solo-cn",
    appPath: "C:\\Trae\\TRAE SOLO CN.exe",
    userDataDir: "D:\\isolated\\user-data",
    extensionsDir: "D:\\isolated\\extensions",
    settingsPath: "D:\\isolated\\user-data\\User\\settings.json",
    extensionId: "cross-agent-theme.cross-agent-theme-sakura",
    themeLabel: "Cross Agent · 樱花",
    hadColorTheme: true,
    originalColorTheme: "Dark",
  };
  const provider = {
    id: "trae-vsix",
    version: "3.9.2",
    discover: async (input) => {
      calls.push({ name: "discover", input });
      return { provider: "trae-vsix", data: { productVersion: "0.1.36" } };
    },
    prepare: async (input) => {
      calls.push({ name: "prepare", input });
      return { provider: "trae-vsix", data: { output: `${input.projectDir}\\sakura.vsix` } };
    },
    inspect: async (input) => {
      calls.push({ name: "inspect", input });
      return { provider: "trae-vsix", data: { declarativeOnly: true } };
    },
    apply: async (input) => {
      calls.push({ name: "apply", input });
      return { provider: "trae-vsix", data: { restoreState }, raw: {} };
    },
    verify: async (input) => {
      calls.push({ name: "verify", input });
      return { provider: "trae-vsix", data: { installed: true, selected: true }, raw: {} };
    },
    restore: async (input) => {
      calls.push({ name: "restore", input });
      return { provider: "trae-vsix", data: { restored: true }, raw: {} };
    },
  };
  return {
    ...dependencies,
    provider: undefined,
    providers: { codedrobe: dependencies.provider, "trae-vsix": provider },
    loadRegistry: async () => ({ software: [] }),
    resolveSoftware: () => ({
      softwareId: "trae",
      displayName: "TRAE SOLO CN",
      providerBindings: [{ provider: "trae-vsix", providerAppId: "trae-solo-cn" }],
    }),
    createTraeThemeProject: async (input) => {
      calls.push({ name: "createTraeThemeProject", input });
      return {
        projectDir: input.outputDir,
        manifestPath: `${input.outputDir}\\package.json`,
        themePath: `${input.outputDir}\\themes\\sakura-color-theme.json`,
        extensionId: "cross-agent-theme.cross-agent-theme-sakura",
        themeLabel: "Cross Agent · 樱花",
      };
    },
    readReceipt: async () => ({
      appId: "trae-solo-cn",
      provider: "trae-vsix",
      appPath: restoreState.appPath,
      themeFile: "D:\\theme\\sakura.vsix",
      userDataDir: restoreState.userDataDir,
      extensionsDir: restoreState.extensionsDir,
      providerState: restoreState,
    }),
    calls,
    restoreState,
  };
}

function codedrobeTraeTestDependencies() {
  const dependencies = testDependencies();
  const calls = [];
  dependencies.resolveSoftware = () => ({
    softwareId: "trae",
    displayName: "TRAE SOLO CN",
    providerBindings: [{ provider: "codedrobe", providerAppId: "traework" }],
  });
  dependencies.createTraeWorkThemeProject = async (input) => {
    calls.push({ name: "createTraeWorkThemeProject", input });
    return {
      projectDir: input.outputDir,
      manifestPath: `${input.outputDir}\\theme.json`,
      cssPath: `${input.outputDir}\\traework.css`,
    };
  };
  dependencies.provider.prepare = async (input) => {
    calls.push({ name: "prepare", input });
    return {
      provider: "codedrobe",
      data: { output: "D:\\theme\\sakura\\sakura.codedrobe-theme" },
    };
  };
  return { ...dependencies, calls };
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

test("validates a contract without resolving or mutating a target", async () => {
  const calls = [];
  const result = await runCli([
    "validate-contract", "--contract", "theme-brief", "--input", "D:\\brief.json", "--json",
  ], {
    readAndValidateContract: async (kind, filename) => {
      calls.push({ kind, filename });
      return { schemaVersion: 1, id: "sakura-glass" };
    },
  });
  assert.equal(result.exitCode, 0);
  assert.deepEqual(calls, [{ kind: "theme-brief", filename: "D:\\brief.json" }]);
  assert.equal(result.value.valid, true);
});

test("requires both contract kind and input path", async () => {
  const result = await runCli(["validate-contract", "--contract", "theme-brief", "--json"]);
  assert.equal(result.exitCode, 2);
  assert.equal(result.value.error.code, "CLI_FLAG_REQUIRED");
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

test("selects the Trae VSIX Provider from the registry binding", async () => {
  const dependencies = traeTestDependencies();

  const discovered = await runCli(
    ["discover", "--software", "trae", "--app-path", "C:\\Trae\\TRAE SOLO CN.exe", "--json"],
    dependencies,
  );

  assert.equal(discovered.exitCode, 0);
  assert.equal(discovered.value.provider, "trae-vsix");
  assert.equal(dependencies.calls[0].name, "discover");
});

test("prepares a Trae Provider-native VSIX from the shared ThemeBrief", async () => {
  const dependencies = traeTestDependencies();

  const result = await runCli(
    [
      "prepare", "--software", "trae", "--preset", "sakura",
      "--output", "D:\\theme\\sakura", "--json",
    ],
    dependencies,
  );

  assert.equal(result.exitCode, 0);
  assert.match(result.value.themeFile, /sakura\.vsix$/);
  assert.deepEqual(
    dependencies.calls.map((call) => call.name),
    ["createTraeThemeProject", "prepare"],
  );
});

test("prepares a CodeDrobe traework package with explicit final assets", async () => {
  const dependencies = codedrobeTraeTestDependencies();

  const result = await runCli(
    [
      "prepare", "--software", "trae", "--preset", "sakura",
      "--hero-image", "D:\\art\\hero.png", "--texture", "D:\\art\\texture.png",
      "--output", "D:\\theme\\sakura", "--json",
    ],
    dependencies,
  );

  assert.equal(result.exitCode, 0);
  assert.match(result.value.themeFile, /sakura\.codedrobe-theme$/);
  assert.deepEqual(
    dependencies.calls.map((call) => call.name),
    ["createTraeWorkThemeProject", "prepare"],
  );
  assert.equal(dependencies.calls[0].input.heroImage, "D:\\art\\hero.png");
  assert.equal(dependencies.calls[0].input.textureImage, "D:\\art\\texture.png");
});

test("persists Trae restore state and forwards isolated directories", async () => {
  const dependencies = traeTestDependencies();
  let completion = null;
  let startInput = null;
  const store = dependencies.createOperationStore();
  dependencies.createOperationStore = () => ({
    ...store,
    start: async (input) => {
      startInput = input;
      return store.start(input);
    },
    complete: async (operation, updates) => {
      completion = updates;
      return store.complete(operation, updates);
    },
  });

  const result = await runCli(
    [
      "apply", "--software", "trae", "--theme", "D:\\theme\\sakura.vsix",
      "--app-path", "C:\\Trae\\TRAE SOLO CN.exe",
      "--user-data-dir", "D:\\isolated\\user-data",
      "--extensions-dir", "D:\\isolated\\extensions",
      "--json",
    ],
    dependencies,
  );

  assert.equal(result.exitCode, 0);
  assert.equal(startInput.provider, "trae-vsix");
  assert.equal(startInput.userDataDir, "D:\\isolated\\user-data");
  assert.equal(startInput.extensionsDir, "D:\\isolated\\extensions");
  assert.deepEqual(completion.providerState, dependencies.restoreState);
  const apply = dependencies.calls.find((call) => call.name === "apply");
  assert.equal(apply.input.userDataDir, "D:\\isolated\\user-data");
  assert.equal(apply.input.extensionsDir, "D:\\isolated\\extensions");
});

test("restores Trae with Provider state read from the receipt", async () => {
  const dependencies = traeTestDependencies();

  const result = await runCli(
    ["restore", "--receipt", "D:\\runtime\\receipt.json", "--json"],
    dependencies,
  );

  assert.equal(result.exitCode, 0);
  const restore = dependencies.calls.find((call) => call.name === "restore");
  assert.deepEqual(restore.input.providerState, dependencies.restoreState);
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

test("blocks a reference image until a separately generated final hero is supplied", async () => {
  const dependencies = testDependencies();
  const inputs = [];
  let projectCalls = 0;
  let cleanupCalls = 0;
  dependencies.createReferenceAssetSession = async () => ({
    reference: { path: "D:\\staging\\reference.png" },
    takeReferenceBytes: () => Buffer.from("private reference bytes"),
    stageFinalAssets: async () => {
      throw new Error("missing hero must block before generated-asset staging");
    },
    cleanup: async () => { cleanupCalls += 1; },
  });
  dependencies.createThemeBrief = async (input) => {
    inputs.push(input);
    return {
      id: "sakura",
      displayName: "樱花",
      mode: "light",
      colors: {},
      source: { type: "image", regenerationRequired: true },
    };
  };
  dependencies.createWorkBuddyThemeProject = async () => {
    projectCalls += 1;
    throw new Error("reference image must not reach the project generator");
  };

  const result = await runCli([
    "prepare", "--software", "workbuddy", "--image", "D:\\private\\reference.png",
    "--description", "soft pink blossoms", "--output", "D:\\theme\\sakura", "--json",
  ], dependencies);

  assert.equal(result.exitCode, 2);
  assert.equal(result.value.error.code, "REFERENCE_IMAGE_REGENERATION_REQUIRED");
  assert.deepEqual(inputs, [{
    imagePath: "D:\\private\\reference.png", description: "soft pink blossoms",
  }]);
  assert.equal(projectCalls, 0);
  assert.equal(cleanupCalls, 1);
});

test("passes only an explicit generated hero for a reference-image theme", async () => {
  const dependencies = testDependencies();
  const transferredPaletteBytes = Buffer.alloc(41, 0x62);
  const expectedPaletteBytes = Buffer.from(transferredPaletteBytes);
  dependencies.createReferenceAssetSession = async () => ({
    directory: "D:\\staging\\reference-assets",
    reference: {
      role: "reference",
      path: "D:\\staging\\reference-assets\\reference.png",
      name: "reference.png",
      mediaType: "image/png",
      size: 41,
      sha256: "b".repeat(64),
    },
    takeReferenceBytes: () => transferredPaletteBytes,
    stageFinalAssets: async () => [{
        role: "hero",
        path: "D:\\staging\\reference-assets\\hero.png",
        name: "hero.png",
        mediaType: "image/png",
        size: 42,
        sha256: "a".repeat(64),
      }],
    cleanup: async () => {},
  });
  let briefInput = null;
  let projectInput = null;
  const brief = validReferenceBrief("D:\\private\\reference.png");
  dependencies.createThemeBrief = async (input) => {
    briefInput = input;
    await Promise.resolve();
    assert.deepEqual(input.imageBytes, expectedPaletteBytes);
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
      "--image", "D:\\private\\reference.png",
      "--hero-image", "D:\\generated\\hero.png",
      "--output", "D:\\theme\\sakura",
      "--json",
    ],
    dependencies,
  );

  assert.equal(result.exitCode, 0);
  assert.deepEqual(briefInput, { imagePath: "D:\\private\\reference.png" });
  assert.equal(result.value.brief.source.imagePath, "D:\\private\\reference.png");
  assert.equal(projectInput.brief.source.type, "generated-image");
  assert.equal(projectInput.brief.source.imagePath, undefined);
  assert.equal(projectInput.heroImage.path, "D:\\staging\\reference-assets\\hero.png");
  assert.equal(projectInput.heroImage.sha256, "a".repeat(64));
  assert.notEqual(projectInput.heroImage.path, briefInput.imagePath);
  assert.equal(transferredPaletteBytes.every((value) => value === 0), true);
});

test("clears transferred palette bytes after ThemeBrief creation fails", async () => {
  const dependencies = testDependencies();
  const transferredPaletteBytes = Buffer.from("session-owned palette bytes");
  const expectedPaletteBytes = Buffer.from(transferredPaletteBytes);
  let cleanupCalls = 0;
  dependencies.createReferenceAssetSession = async () => ({
    reference: { path: "D:\\staging\\reference.png" },
    takeReferenceBytes: () => transferredPaletteBytes,
    stageFinalAssets: async () => {
      throw new Error("ThemeBrief failure must stop before final asset staging");
    },
    cleanup: async () => { cleanupCalls += 1; },
  });
  dependencies.createThemeBrief = async (input) => {
    await Promise.resolve();
    assert.deepEqual(input.imageBytes, expectedPaletteBytes);
    throw new Error("synthetic ThemeBrief creation failure");
  };

  const result = await runCli([
    "prepare", "--software", "workbuddy", "--image", "D:\\private\\reference.png",
    "--output", "D:\\theme\\failed", "--json",
  ], dependencies);

  assert.equal(result.exitCode, 1);
  assert.equal(result.value.error.message, "synthetic ThemeBrief creation failure");
  assert.equal(transferredPaletteBytes.every((value) => value === 0), true);
  assert.equal(cleanupCalls, 1);
});

test("uses one reference snapshot for palette extraction and later reuse rejection", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-reference-session-race-"));
  const reference = join(root, "reference.png");
  const hero = join(root, "hero.png");
  const originalBytes = Buffer.from("private palette reference bytes");
  const expectedHash = createHash("sha256").update(originalBytes).digest("hex");
  let paletteInputPath = null;
  let paletteInputHash = null;
  let projectCalls = 0;
  try {
    await writeFile(reference, originalBytes);
    await writeFile(hero, originalBytes);
    const dependencies = testDependencies();
    dependencies.createThemeBrief = async (input) => {
      paletteInputPath = input.imagePath;
      paletteInputHash = createHash("sha256")
        .update(input.imageBytes)
        .digest("hex");
      await writeFile(reference, "replacement reference bytes");
      return validReferenceBrief(input.imagePath);
    };
    dependencies.createWorkBuddyThemeProject = async () => {
      projectCalls += 1;
      throw new Error("reused reference must not reach the generator");
    };

    const result = await runCli([
      "prepare", "--software", "workbuddy", "--image", reference,
      "--hero-image", hero, "--output", join(root, "output"), "--json",
    ], dependencies);

    assert.equal(result.exitCode, 2);
    assert.equal(result.value.error.code, "REFERENCE_ASSET_REUSE_FORBIDDEN");
    assert.equal(paletteInputPath, reference);
    assert.equal(paletteInputHash, expectedHash);
    assert.equal(result.value.error.details.referenceSha256, paletteInputHash);
    assert.equal(result.value.error.details.assetSha256, paletteInputHash);
    assert.equal(projectCalls, 0);
    await access(paletteInputPath);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("keeps palette input immutable when the staged reference is replaced", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-reference-palette-replaced-"));
  const reference = join(root, "reference.png");
  const hero = join(root, "hero.png");
  const originalBytes = await readFile(fileURLToPath(
    new URL("../assets/presets/sakura-glass/hero.png", import.meta.url),
  ));
  const replacementBytes = await readFile(fileURLToPath(
    new URL("../assets/presets/amber-study/hero.png", import.meta.url),
  ));
  const originalHash = createHash("sha256").update(originalBytes).digest("hex");
  let sessionHash = null;
  let stagingDirectory = null;
  let paletteInputPath = null;
  let paletteInputHash = null;
  let projectCalls = 0;
  try {
    await writeFile(reference, originalBytes);
    await writeFile(hero, replacementBytes);
    const dependencies = testDependencies();
    dependencies.createReferenceAssetSession = async (input) => {
      const session = await referenceAssets.createReferenceAssetSession(input);
      sessionHash = session.reference.sha256;
      stagingDirectory = session.directory;
      await writeFile(session.reference.path, replacementBytes);
      return session;
    };
    dependencies.createThemeBrief = async (input) => {
      paletteInputPath = input.imagePath;
      const bytes = input.imageBytes ?? await readFile(input.imagePath);
      paletteInputHash = createHash("sha256").update(bytes).digest("hex");
      return createThemeBrief(input);
    };
    dependencies.createWorkBuddyThemeProject = async () => {
      projectCalls += 1;
      throw new Error("a replaced staged reference must not reach final publication");
    };

    const result = await runCli([
      "prepare", "--software", "workbuddy", "--image", reference,
      "--hero-image", hero, "--output", join(root, "output"), "--json",
    ], dependencies);

    assert.equal(result.exitCode, 2);
    assert.equal(result.value.error.code, "REFERENCE_ASSET_STAGING_MISMATCH");
    assert.equal(sessionHash, originalHash);
    assert.equal(paletteInputPath, reference);
    assert.equal(paletteInputHash, sessionHash);
    assert.equal(projectCalls, 0);
    await assert.rejects(access(stagingDirectory), { code: "ENOENT" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("uses immutable palette bytes after staging deletion and still rejects the original bytes", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-reference-palette-deleted-"));
  const reference = join(root, "reference.png");
  const hero = join(root, "hero.png");
  const originalBytes = await readFile(fileURLToPath(
    new URL("../assets/presets/sakura-glass/hero.png", import.meta.url),
  ));
  const originalHash = createHash("sha256").update(originalBytes).digest("hex");
  let sessionHash = null;
  let paletteInputHash = null;
  let projectCalls = 0;
  try {
    await writeFile(reference, originalBytes);
    await writeFile(hero, originalBytes);
    const dependencies = testDependencies();
    dependencies.createReferenceAssetSession = async (input) => {
      const session = await referenceAssets.createReferenceAssetSession(input);
      sessionHash = session.reference.sha256;
      await rm(session.reference.path, { force: true });
      return session;
    };
    dependencies.createThemeBrief = async (input) => {
      const bytes = input.imageBytes ?? await readFile(input.imagePath);
      paletteInputHash = createHash("sha256").update(bytes).digest("hex");
      return createThemeBrief(input);
    };
    dependencies.createWorkBuddyThemeProject = async () => {
      projectCalls += 1;
      throw new Error("reused original bytes must not reach final publication");
    };

    const result = await runCli([
      "prepare", "--software", "workbuddy", "--image", reference,
      "--hero-image", hero, "--output", join(root, "output"), "--json",
    ], dependencies);

    assert.equal(result.exitCode, 2);
    assert.equal(result.value.error.code, "REFERENCE_ASSET_REUSE_FORBIDDEN");
    assert.equal(sessionHash, originalHash);
    assert.equal(paletteInputHash, sessionHash);
    assert.equal(result.value.error.details.referenceSha256, sessionHash);
    assert.equal(result.value.error.details.assetSha256, sessionHash);
    assert.equal(projectCalls, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects silently reusing the reference image as the final hero", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-reference-"));
  try {
    const reference = join(root, "reference.png");
    await writeFile(reference, "reference bytes");
    const { result, projectCalls } = await runReferencePrepare({ reference, hero: reference });
    assert.equal(result.exitCode, 2);
    assert.equal(result.value.error.code, "REFERENCE_ASSET_REUSE_FORBIDDEN");
    assert.equal(projectCalls, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects the exact reference path as the final texture before project generation", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-reference-"));
  try {
    const reference = join(root, "reference.png");
    const hero = join(root, "generated.png");
    await writeFile(reference, "reference bytes");
    await writeFile(hero, "different generated bytes");
    const { result, projectCalls } = await runReferencePrepare({ reference, hero, texture: reference });
    assert.equal(result.exitCode, 2);
    assert.equal(result.value.error.code, "REFERENCE_ASSET_REUSE_FORBIDDEN");
    assert.equal(projectCalls, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects a hardlink to the reference as the final hero", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-reference-"));
  try {
    const reference = join(root, "reference.png");
    const hero = join(root, "hero.png");
    await writeFile(reference, "reference bytes");
    await link(reference, hero);
    const { result, projectCalls } = await runReferencePrepare({ reference, hero });
    assert.equal(result.exitCode, 2);
    assert.equal(result.value.error.code, "REFERENCE_ASSET_REUSE_FORBIDDEN");
    assert.equal(projectCalls, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects a symlink to the reference as the final hero when supported", async (context) => {
  const root = await mkdtemp(join(tmpdir(), "theme-reference-"));
  try {
    const reference = join(root, "reference.png");
    const hero = join(root, "hero.png");
    await writeFile(reference, "reference bytes");
    try {
      await symlink(reference, hero, "file");
    } catch (error) {
      if (["EPERM", "EACCES", "ENOSYS"].includes(error?.code)) {
        context.skip(`symlink unavailable: ${error.code}`);
        return;
      }
      throw error;
    }
    const { result, projectCalls } = await runReferencePrepare({ reference, hero });
    assert.equal(result.exitCode, 2);
    assert.equal(result.value.error.code, "REFERENCE_ASSET_REUSE_FORBIDDEN");
    assert.equal(projectCalls, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects a byte-for-byte copy of the reference as the final hero", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-reference-"));
  try {
    const reference = join(root, "reference.png");
    const hero = join(root, "hero.png");
    await writeFile(reference, "reference bytes");
    await copyFile(reference, hero);
    const { result, projectCalls } = await runReferencePrepare({ reference, hero });
    assert.equal(result.exitCode, 2);
    assert.equal(result.value.error.code, "REFERENCE_ASSET_REUSE_FORBIDDEN");
    assert.equal(projectCalls, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects a byte-for-byte copy of the reference as the final texture", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-reference-"));
  try {
    const reference = join(root, "reference.png");
    const hero = join(root, "hero.png");
    const texture = join(root, "texture.png");
    await writeFile(reference, "reference bytes");
    await writeFile(hero, "different generated bytes");
    await copyFile(reference, texture);
    const { result, projectCalls } = await runReferencePrepare({ reference, hero, texture });
    assert.equal(result.exitCode, 2);
    assert.equal(result.value.error.code, "REFERENCE_ASSET_REUSE_FORBIDDEN");
    assert.equal(projectCalls, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("accepts genuinely regenerated final assets with different content", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-reference-"));
  try {
    const reference = join(root, "reference.png");
    const hero = join(root, "hero.png");
    const texture = join(root, "texture.png");
    await writeFile(reference, "reference bytes");
    await writeFile(hero, "different generated hero bytes");
    await writeFile(texture, "different generated texture bytes");
    const { result, projectCalls, projectInput } = await runReferencePrepare({ reference, hero, texture });
    assert.equal(result.exitCode, 0);
    assert.equal(projectCalls, 1);
    assert.equal(projectInput.brief.source.type, "generated-image");
    assert.equal(projectInput.brief.source.imagePath, undefined);
    assert.doesNotMatch(JSON.stringify(projectInput), new RegExp(reference.replace(/[\\.^$*+?()[\]{}|]/g, "\\$&"), "i"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("snapshots final assets before generator use so replacing the original cannot leak the reference", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-reference-race-"));
  const reference = join(root, "reference.png");
  const hero = join(root, "hero.png");
  const output = join(root, "output");
  const referenceBytes = Buffer.from("private reference bytes");
  const generatedBytes = Buffer.from("independently generated hero bytes");
  let stageDirectory = null;
  let generatorInput = null;
  try {
    await writeFile(reference, referenceBytes);
    await writeFile(hero, generatedBytes);
    const originalBrief = validReferenceBrief(reference);
    assert.deepEqual(validateContract("theme-brief", originalBrief), { valid: true, errors: [] });

    const dependencies = testDependencies();
    dependencies.createThemeBrief = async () => originalBrief;
    dependencies.createReferenceAssetSession = async (input) => {
      assert.equal(typeof referenceAssets.createReferenceAssetSession, "function");
      const session = await referenceAssets.createReferenceAssetSession(input);
      stageDirectory = session.directory;
      const stageFinalAssets = session.stageFinalAssets.bind(session);
      session.stageFinalAssets = async (assets) => {
        const staged = await stageFinalAssets(assets);
        await writeFile(hero, referenceBytes);
        return staged;
      };
      return session;
    };
    dependencies.createWorkBuddyThemeProject = async (input) => {
      generatorInput = input;
      return createWorkBuddyThemeProject(input);
    };

    const result = await runCli([
      "prepare", "--software", "workbuddy", "--image", reference,
      "--hero-image", hero, "--output", output, "--json",
    ], dependencies);

    assert.equal(result.exitCode, 0);
    assert.ok(stageDirectory);
    assert.notEqual(generatorInput.heroImage.path, hero);
    assert.equal(resolve(generatorInput.heroImage.path).startsWith(resolve(stageDirectory)), true);
    assert.equal(generatorInput.heroImage.size, generatedBytes.length);
    assert.equal(generatorInput.brief.source.type, "generated-image");
    assert.deepEqual(validateContract("theme-brief", generatorInput.brief), { valid: true, errors: [] });
    assert.doesNotMatch(JSON.stringify(generatorInput), new RegExp(reference.replace(/[\\.^$*+?()[\]{}|]/g, "\\$&"), "i"));
    assert.deepEqual(await readFile(join(output, "assets", "hero.png")), generatedBytes);
    assert.equal((await readdir(output, { recursive: true })).some((name) => name.endsWith(".tmp")), false);
    await assert.rejects(access(stageDirectory), { code: "ENOENT" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("real WorkBuddy and TraeWork project generators never publish the reference snapshot", async () => {
  for (const target of [
    {
      software: "workbuddy",
      appId: "workbuddy",
      createProject: createWorkBuddyThemeProject,
    },
    {
      software: "traework",
      appId: "traework",
      createProject: createTraeWorkThemeProject,
    },
  ]) {
    const root = await mkdtemp(join(tmpdir(), `theme-reference-no-leak-${target.appId}-`));
    const reference = join(root, "reference.png");
    const hero = join(root, "hero.png");
    const output = join(root, "output");
    const referenceBytes = Buffer.from(`private ${target.appId} reference bytes`);
    const generatedBytes = Buffer.from(`independently generated ${target.appId} hero bytes`);
    let paletteInputPath = null;
    let paletteInputHash = null;
    let paletteBytesEnumerable = null;
    try {
      await writeFile(reference, referenceBytes);
      await writeFile(hero, generatedBytes);
      const dependencies = testDependencies();
      dependencies.resolveSoftware = () => ({
        softwareId: target.appId,
        providerBindings: [{ provider: "codedrobe", providerAppId: target.appId }],
      });
      dependencies.createThemeBrief = async (input) => {
        paletteInputPath = input.imagePath;
        paletteInputHash = createHash("sha256").update(input.imageBytes).digest("hex");
        paletteBytesEnumerable = Object.keys(input).includes("imageBytes");
        return validReferenceBrief(input.imagePath);
      };
      if (target.appId === "workbuddy") {
        dependencies.createWorkBuddyThemeProject = target.createProject;
      } else {
        dependencies.createTraeWorkThemeProject = target.createProject;
      }

      const result = await runCli([
        "prepare", "--software", target.software, "--image", reference,
        "--hero-image", hero, "--output", output, "--json",
      ], dependencies);

      assert.equal(result.exitCode, 0, target.appId);
      assert.equal(result.value.brief.source.imagePath, reference, target.appId);
      assert.equal(paletteInputPath, reference, target.appId);
      assert.equal(
        paletteInputHash,
        createHash("sha256").update(referenceBytes).digest("hex"),
        target.appId,
      );
      assert.equal(paletteBytesEnumerable, false, target.appId);
      assert.equal(Object.hasOwn(result.value.brief, "imageBytes"), false, target.appId);
      assert.deepEqual(await readFile(join(output, "assets", "hero.png")), generatedBytes);
      const publishedText = [
        await readFile(result.value.project.manifestPath, "utf8"),
        await readFile(result.value.project.cssPath, "utf8"),
      ].join("\n");
      assert.equal(publishedText.includes(reference), false, target.appId);
      assert.equal(publishedText.includes(paletteInputPath), false, target.appId);
      assert.equal(publishedText.includes(referenceBytes.toString("utf8")), false, target.appId);
      assert.equal(
        (await readdir(output, { recursive: true })).some((name) => (
          name.endsWith(".tmp") || name.endsWith(".backup") || name.includes("reference")
        )),
        false,
        target.appId,
      );
      await access(paletteInputPath);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }
});

test("cleans the exclusive staging directory when project generation fails", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-reference-cleanup-"));
  const reference = join(root, "reference.png");
  const hero = join(root, "hero.png");
  let stageDirectory = null;
  try {
    await writeFile(reference, "reference bytes");
    await writeFile(hero, "different hero bytes");
    const dependencies = testDependencies();
    dependencies.createThemeBrief = async () => validReferenceBrief(reference);
    dependencies.createReferenceAssetSession = async (input) => {
      assert.equal(typeof referenceAssets.createReferenceAssetSession, "function");
      const session = await referenceAssets.createReferenceAssetSession(input);
      stageDirectory = session.directory;
      return session;
    };
    dependencies.createWorkBuddyThemeProject = async () => {
      throw new Error("synthetic generator failure");
    };

    const result = await runCli([
      "prepare", "--software", "workbuddy", "--image", reference,
      "--hero-image", hero, "--output", join(root, "output"), "--json",
    ], dependencies);

    assert.equal(result.exitCode, 1);
    assert.ok(stageDirectory);
    await assert.rejects(access(stageDirectory), { code: "ENOENT" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("reports cleanup failure without losing the project build error", async () => {
  const dependencies = testDependencies();
  const stagingRoot = "D:\\staging\\persistent-cleanup-failure";
  dependencies.createReferenceAssetSession = async () => ({
    directory: stagingRoot,
    reference: {
      role: "reference",
      path: `${stagingRoot}\\reference.png`,
      name: "reference.png",
      mediaType: "image/png",
      size: 17,
      sha256: "b".repeat(64),
    },
    takeReferenceBytes: () => Buffer.alloc(17, 0x62),
    stageFinalAssets: async () => [{
      role: "hero",
      path: `${stagingRoot}\\hero.png`,
      name: "hero.png",
      mediaType: "image/png",
      size: 18,
      sha256: "a".repeat(64),
    }],
    cleanup: async () => {
      throw new ThemeSkillError(
        "REFERENCE_ASSET_CLEANUP_FAILED",
        "synthetic cleanup failure",
        { stagingRoot, attempts: 3, cleanupError: { code: "EBUSY" } },
      );
    },
  });
  dependencies.createThemeBrief = async (input) => validReferenceBrief(input.imagePath);
  dependencies.createWorkBuddyThemeProject = async () => {
    throw new Error("synthetic project build failure");
  };

  const result = await runCli([
    "prepare", "--software", "workbuddy", "--image", "D:\\private\\reference.png",
    "--hero-image", "D:\\generated\\hero.png", "--output", "D:\\theme\\failed", "--json",
  ], dependencies);

  assert.equal(result.exitCode, 2);
  assert.equal(result.value.error.code, "REFERENCE_ASSET_CLEANUP_FAILED");
  assert.equal(result.value.error.details.stagingRoot, stagingRoot);
  assert.equal(result.value.error.details.originalError.message, "synthetic project build failure");
});

test("rejects missing and directory final assets with a stable error", async () => {
  const root = await mkdtemp(join(tmpdir(), "theme-reference-"));
  try {
    const reference = join(root, "reference.png");
    const missing = join(root, "missing.png");
    const directory = join(root, "directory.png");
    await writeFile(reference, "reference bytes");
    await mkdir(directory);
    for (const hero of [missing, directory]) {
      const { result, projectCalls } = await runReferencePrepare({ reference, hero });
      assert.equal(result.exitCode, 2);
      assert.equal(result.value.error.code, "REFERENCE_ASSET_INVALID");
      assert.equal(projectCalls, 0);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("resolves canonical preset assets inside the trusted pack by default", async () => {
  const dependencies = testDependencies();
  let projectInput = null;
  dependencies.createThemeBrief = createThemeBrief;
  dependencies.resolveThemePackAssets = resolveThemePackAssets;
  dependencies.createWorkBuddyThemeProject = async (input) => {
    projectInput = input;
    return {
      projectDir: input.outputDir,
      manifestPath: join(input.outputDir, "theme.json"),
      cssPath: join(input.outputDir, "workbuddy.css"),
    };
  };

  const result = await runCli([
    "prepare", "--software", "workbuddy", "--preset", "sakura-glass",
    "--output", "D:\\theme\\sakura-glass", "--json",
  ], dependencies);

  assert.equal(result.exitCode, 0);
  const packRoot = resolve("assets", "presets", "sakura-glass");
  for (const filename of [projectInput.heroImage, projectInput.textureImage]) {
    assert.equal(isAbsolute(filename), true);
    assert.equal(relative(packRoot, filename).startsWith(".."), false);
  }
  assert.equal(projectInput.heroImage, join(packRoot, "hero.png"));
  assert.equal(projectInput.textureImage, join(packRoot, "texture.png"));
});

test("lets explicit final assets override canonical pack defaults", async () => {
  const dependencies = testDependencies();
  let projectInput = null;
  dependencies.createThemeBrief = createThemeBrief;
  dependencies.resolveThemePackAssets = resolveThemePackAssets;
  dependencies.createWorkBuddyThemeProject = async (input) => {
    projectInput = input;
    return {
      projectDir: input.outputDir,
      manifestPath: join(input.outputDir, "theme.json"),
      cssPath: join(input.outputDir, "workbuddy.css"),
    };
  };

  const result = await runCli([
    "prepare", "--software", "workbuddy", "--preset", "sakura-glass",
    "--hero-image", "D:\\generated\\hero.png", "--texture", "D:\\generated\\texture.png",
    "--output", "D:\\theme\\sakura-glass", "--json",
  ], dependencies);

  assert.equal(result.exitCode, 0);
  assert.equal(projectInput.heroImage, "D:\\generated\\hero.png");
  assert.equal(projectInput.textureImage, "D:\\generated\\texture.png");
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
  assert.equal(value[0].id, "amber-study");
});
