import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

import { createThemeBrief } from "../src/theme-brief.mjs";
import { createTraeVsixProvider } from "../src/providers/trae-vsix.mjs";
import { createTraeThemeProject } from "../src/trae-theme-project.mjs";

async function createFakeTrae(root) {
  const appPath = join(root, "TRAE SOLO CN.exe");
  const productPath = join(root, "resources", "app", "product.json");
  const cliScript = join(root, "resources", "app", "out", "cli.js");
  await mkdir(dirname(cliScript), { recursive: true });
  await writeFile(appPath, "", "utf8");
  await writeFile(cliScript, "", "utf8");
  await writeFile(
    productPath,
    `{
      "appVersion": "0.1.36",
      "tronBuildVersion": "2.3.55112",
      "applicationName": "trae-solo-cn",
      "vscodeVersion": "1.107.1"
    }`,
    "utf8",
  );
  return appPath;
}

async function createVsix(root, { executable = false, remote = false } = {}) {
  const extensionRoot = join(root, "extension");
  const themeRelative = "themes/test-color-theme.json";
  await mkdir(join(extensionRoot, "themes"), { recursive: true });
  const manifest = {
    name: "cross-agent-theme-test",
    displayName: "Cross Agent Test",
    version: "1.0.0",
    publisher: "cross-agent-theme",
    engines: { vscode: "^1.107.0" },
    categories: ["Themes"],
    ...(executable ? { main: "./index.js", activationEvents: ["*"] } : {}),
    contributes: {
      themes: [{ label: "Cross Agent Test", uiTheme: "vs", path: `./${themeRelative}` }],
    },
  };
  const theme = {
    colors: { "editor.background": "#FFF8FA" },
    tokenColors: [],
    ...(remote ? { include: "https://example.com/theme.json" } : {}),
  };
  await writeFile(join(extensionRoot, "package.json"), JSON.stringify(manifest), "utf8");
  await writeFile(join(extensionRoot, themeRelative), JSON.stringify(theme), "utf8");
  if (executable) await writeFile(join(extensionRoot, "index.js"), "export {};", "utf8");
  const vsixPath = join(root, executable || remote ? "unsafe.vsix" : "safe.vsix");
  const archived = spawnSync("tar", ["-a", "-cf", vsixPath, "-C", root, "extension"], {
    encoding: "utf8",
  });
  assert.equal(archived.status, 0, archived.stderr);
  return vsixPath;
}

test("discovers the exact supported Trae product and CLI", async () => {
  const root = await mkdtemp(join(tmpdir(), "trae-provider-discover-"));
  try {
    const appPath = await createFakeTrae(root);
    const provider = createTraeVsixProvider();

    const result = await provider.discover({ appId: "trae-solo-cn", appPath });

    assert.equal(result.provider, "trae-vsix");
    assert.equal(result.providerVersion, "3.9.2");
    assert.equal(result.data.productVersion, "0.1.36");
    assert.equal(result.data.buildVersion, "2.3.55112");
    assert.equal(result.data.vscodeVersion, "1.107.1");
    assert.match(result.data.cliScript, /resources[\\/]app[\\/]out[\\/]cli\.js$/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("requires isolated user data and extension directories before apply", async () => {
  const provider = createTraeVsixProvider();

  await assert.rejects(
    provider.apply({
      appId: "trae-solo-cn",
      appPath: "C:\\Trae\\TRAE SOLO CN.exe",
      themeFile: "C:\\theme.vsix",
    }),
    { code: "TRAE_ISOLATED_PROFILE_REQUIRED" },
  );
});

test("packages a generated Trae theme project into an inspectable VSIX", async () => {
  const root = await mkdtemp(join(tmpdir(), "trae-provider-package-"));
  try {
    const project = await createTraeThemeProject({
      brief: await createThemeBrief({ preset: "sakura" }),
      outputDir: join(root, "project"),
    });
    const outputFile = join(root, "sakura.vsix");
    const provider = createTraeVsixProvider();

    const prepared = await provider.prepare({ projectDir: project.projectDir, outputFile });

    assert.equal(prepared.data.output, outputFile);
    assert.ok((await stat(outputFile)).size > 0);
    assert.equal(
      (await provider.inspect({ appId: "trae-solo-cn", themeFile: outputFile })).data.declarativeOnly,
      true,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("inspects a declarative VSIX and rejects executable or remote content", async () => {
  const root = await mkdtemp(join(tmpdir(), "trae-provider-inspect-"));
  try {
    const provider = createTraeVsixProvider();
    const safe = await createVsix(join(root, "safe"));
    const executable = await createVsix(join(root, "executable"), { executable: true });
    const remote = await createVsix(join(root, "remote"), { remote: true });

    const inspected = await provider.inspect({ appId: "trae-solo-cn", themeFile: safe });

    assert.equal(inspected.data.declarativeOnly, true);
    assert.equal(inspected.data.extensionId, "cross-agent-theme.cross-agent-theme-test");
    assert.equal(inspected.data.themeLabel, "Cross Agent Test");
    await assert.rejects(
      provider.inspect({ appId: "trae-solo-cn", themeFile: executable }),
      { code: "TRAE_THEME_UNSAFE" },
    );
    await assert.rejects(
      provider.inspect({ appId: "trae-solo-cn", themeFile: remote }),
      { code: "TRAE_THEME_UNSAFE" },
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("applies through the native CLI and restores the original theme idempotently", async () => {
  const root = await mkdtemp(join(tmpdir(), "trae-provider-loop-"));
  try {
    const appPath = await createFakeTrae(join(root, "app"));
    const userDataDir = join(root, "user-data");
    const extensionsDir = join(root, "extensions");
    const settingsPath = join(userDataDir, "User", "settings.json");
    const calls = [];
    let installed = false;
    await mkdir(dirname(settingsPath), { recursive: true });
    await writeFile(
      settingsPath,
      `${JSON.stringify({ "workbench.colorTheme": "Dark", "editor.fontSize": 14 }, null, 2)}\n`,
      "utf8",
    );
    const packageData = {
      extensionId: "cross-agent-theme.cross-agent-theme-sakura",
      themeLabel: "Cross Agent · 樱花",
      packageVersion: "1.0.0",
      declarativeOnly: true,
    };
    const provider = createTraeVsixProvider({
      inspectVsix: async () => packageData,
      runCli: async ({ args }) => {
        if (args.includes("--install-extension")) {
          const before = JSON.parse(await readFile(settingsPath, "utf8"));
          assert.equal(before["workbench.colorTheme"], "Dark");
          installed = true;
          calls.push("install");
          return { status: 0, stdout: "installed", stderr: "" };
        }
        if (args.includes("--list-extensions")) {
          calls.push("list");
          return {
            status: 0,
            stdout: installed ? `${packageData.extensionId}@1.0.0\n` : "",
            stderr: "",
          };
        }
        if (args.includes("--uninstall-extension")) {
          const restored = JSON.parse(await readFile(settingsPath, "utf8"));
          assert.equal(restored["workbench.colorTheme"], "Dark");
          installed = false;
          calls.push("uninstall");
          return { status: 0, stdout: "uninstalled", stderr: "" };
        }
        throw new Error(`Unexpected CLI arguments: ${args.join(" ")}`);
      },
    });

    const applied = await provider.apply({
      appId: "trae-solo-cn",
      appPath,
      themeFile: join(root, "sakura.vsix"),
      userDataDir,
      extensionsDir,
    });

    assert.equal(
      JSON.parse(await readFile(settingsPath, "utf8"))["workbench.colorTheme"],
      packageData.themeLabel,
    );
    assert.deepEqual(calls, ["install"]);

    const verified = await provider.verify({
      appId: "trae-solo-cn",
      appPath,
      themeFile: join(root, "sakura.vsix"),
      userDataDir,
      extensionsDir,
    });
    assert.equal(verified.data.installed, true);
    assert.equal(verified.data.selected, true);

    const restored = await provider.restore({ providerState: applied.data.restoreState });
    assert.equal(restored.data.restored, true);
    assert.equal(
      JSON.parse(await readFile(settingsPath, "utf8"))["workbench.colorTheme"],
      "Dark",
    );

    const repeated = await provider.restore({ providerState: applied.data.restoreState });
    assert.equal(repeated.data.restored, true);
    assert.deepEqual(calls, ["install", "list", "list", "uninstall", "list"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
