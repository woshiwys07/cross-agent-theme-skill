import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  access,
  mkdir,
  readFile,
  rename,
  writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

import { ThemeSkillError } from "../errors.mjs";

const PROVIDER_VERSION = "3.9.2";
const VERIFIED_PRODUCT_VERSION = "0.1.36";
const REMOTE_RESOURCE = /@import|https?:\/\/|javascript:/i;
const EXECUTABLE_FILE = /\.(?:cjs|js|mjs|node)$/i;

function normalized(data, raw = data) {
  return {
    provider: "trae-vsix",
    providerVersion: PROVIDER_VERSION,
    data,
    raw,
  };
}

function requireAppId(appId) {
  if (appId !== "trae-solo-cn") {
    throw new ThemeSkillError(
      "TRAE_TARGET_INVALID",
      `trae-vsix Provider 不支持目标“${appId}”。`,
    );
  }
}

function productField(source, name) {
  return source.match(new RegExp(`"${name}"\\s*:\\s*"([^"]+)"`))?.[1] ?? null;
}

async function readInstallation(appPath) {
  const executable = resolve(
    appPath ?? join(process.env.LOCALAPPDATA ?? "", "Programs", "TRAE SOLO CN", "TRAE SOLO CN.exe"),
  );
  const appRoot = dirname(executable);
  const productPath = join(appRoot, "resources", "app", "product.json");
  const cliScript = join(appRoot, "resources", "app", "out", "cli.js");
  try {
    await Promise.all([access(executable), access(productPath), access(cliScript)]);
  } catch (error) {
    throw new ThemeSkillError(
      "TRAE_INSTALLATION_NOT_FOUND",
      "没有找到完整的 TRAE SOLO CN 安装目录。",
      { appPath: executable, cause: error.message },
    );
  }
  const product = await readFile(productPath, "utf8");
  return {
    appPath: executable,
    cliScript,
    productPath,
    productVersion: productField(product, "appVersion"),
    buildVersion: productField(product, "tronBuildVersion"),
    vscodeVersion: productField(product, "vscodeVersion"),
    applicationName: productField(product, "applicationName"),
  };
}

function samePath(left, right) {
  return resolve(left).toLocaleLowerCase() === resolve(right).toLocaleLowerCase();
}

function requireIsolation(userDataDir, extensionsDir) {
  if (!userDataDir || !extensionsDir) {
    throw new ThemeSkillError(
      "TRAE_ISOLATED_PROFILE_REQUIRED",
      "Trae experimental apply 必须同时指定 --user-data-dir 和 --extensions-dir。",
    );
  }
  const userData = resolve(userDataDir);
  const extensions = resolve(extensionsDir);
  const mainUserData = join(process.env.APPDATA ?? "", "TRAE SOLO CN");
  const mainExtensions = join(process.env.USERPROFILE ?? "", ".trae-cn", "extensions");
  if (
    samePath(userData, extensions) ||
    (process.env.APPDATA && samePath(userData, mainUserData)) ||
    (process.env.USERPROFILE && samePath(extensions, mainExtensions))
  ) {
    throw new ThemeSkillError(
      "TRAE_ISOLATED_PROFILE_REQUIRED",
      "Trae experimental apply 拒绝使用主配置目录或重叠目录。",
      { userDataDir: userData, extensionsDir: extensions },
    );
  }
  return { userDataDir: userData, extensionsDir: extensions };
}

function archiveCommand(args) {
  const result = spawnSync("tar", args, {
    encoding: "utf8",
    windowsHide: true,
    timeout: 15_000,
  });
  if (result.error || result.status !== 0) {
    throw new ThemeSkillError(
      "TRAE_THEME_ARCHIVE_INVALID",
      "无法只读检查 VSIX 内容。",
      { args, status: result.status, stderr: result.stderr, cause: result.error?.message },
    );
  }
  return result.stdout;
}

function safeArchivePath(value) {
  const normalizedPath = String(value).replaceAll("\\", "/").replace(/^\.\//, "");
  if (!normalizedPath || normalizedPath.startsWith("/") || normalizedPath.includes("../")) {
    throw new ThemeSkillError("TRAE_THEME_UNSAFE", "VSIX 主题路径不安全。", { path: value });
  }
  return normalizedPath;
}

function validatePackage({ entries, manifest, theme, themePath }) {
  const themes = manifest?.contributes?.themes;
  const executableEntries = entries.filter((entry) => EXECUTABLE_FILE.test(entry));
  const unsafe =
    !Array.isArray(themes) ||
    themes.length !== 1 ||
    typeof manifest.name !== "string" ||
    typeof manifest.publisher !== "string" ||
    typeof manifest.version !== "string" ||
    manifest.main !== undefined ||
    manifest.browser !== undefined ||
    manifest.activationEvents !== undefined ||
    manifest.scripts !== undefined ||
    executableEntries.length > 0 ||
    REMOTE_RESOURCE.test(JSON.stringify({ manifest, theme }));
  if (unsafe) {
    throw new ThemeSkillError(
      "TRAE_THEME_UNSAFE",
      "Trae VSIX 必须是单主题、无执行入口、无脚本和无远程资源的声明式扩展。",
      { executableEntries, themeCount: Array.isArray(themes) ? themes.length : null },
    );
  }
  return {
    extensionId: `${manifest.publisher}.${manifest.name}`,
    packageVersion: manifest.version,
    themeLabel: themes[0].label,
    themePath,
    declarativeOnly: true,
    fileCount: entries.length,
  };
}

async function defaultInspectVsix(themeFile) {
  const archive = resolve(themeFile);
  const entries = archiveCommand(["-tf", archive])
    .split(/\r?\n/)
    .map((entry) => entry.trim().replaceAll("\\", "/"))
    .filter(Boolean);
  const manifestEntry = entries.find((entry) => entry === "extension/package.json");
  if (!manifestEntry) {
    throw new ThemeSkillError("TRAE_THEME_ARCHIVE_INVALID", "VSIX 缺少 extension/package.json。", {
      themeFile: archive,
    });
  }
  let manifest;
  try {
    manifest = JSON.parse(archiveCommand(["-xOf", archive, manifestEntry]));
  } catch (error) {
    throw new ThemeSkillError("TRAE_THEME_ARCHIVE_INVALID", "VSIX 扩展清单不是有效 JSON。", {
      cause: error.message,
    });
  }
  const relativeThemePath = safeArchivePath(manifest?.contributes?.themes?.[0]?.path ?? "");
  const themeEntry = `extension/${relativeThemePath}`;
  if (!entries.includes(themeEntry)) {
    throw new ThemeSkillError("TRAE_THEME_ARCHIVE_INVALID", "VSIX 缺少清单声明的主题 JSON。", {
      themeEntry,
    });
  }
  let theme;
  try {
    theme = JSON.parse(archiveCommand(["-xOf", archive, themeEntry]));
  } catch (error) {
    throw new ThemeSkillError("TRAE_THEME_ARCHIVE_INVALID", "VSIX 主题不是有效 JSON。", {
      cause: error.message,
    });
  }
  return validatePackage({ entries, manifest, theme, themePath: relativeThemePath });
}

async function defaultPackageVsix({ projectDir, outputFile }) {
  const { createVSIX } = await import("@vscode/vsce");
  await createVSIX({
    cwd: resolve(projectDir),
    packagePath: resolve(outputFile),
    dependencies: false,
    useYarn: false,
    allowMissingRepository: true,
    skipLicense: true,
  });
  return resolve(outputFile);
}

async function defaultRunCli({ appPath, cliScript, args }) {
  const result = spawnSync(resolve(appPath), [resolve(cliScript), ...args], {
    encoding: "utf8",
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    windowsHide: true,
    timeout: 30_000,
  });
  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    error: result.error?.message ?? null,
  };
}

function requireCliSuccess(result, operation) {
  if (result?.status !== 0) {
    throw new ThemeSkillError(
      "TRAE_CLI_FAILED",
      `TRAE CLI ${operation} 失败。`,
      { operation, status: result?.status ?? null, stdout: result?.stdout, stderr: result?.stderr, error: result?.error },
    );
  }
  return result;
}

async function readSettings(settingsPath) {
  try {
    return { existed: true, value: JSON.parse(await readFile(settingsPath, "utf8")) };
  } catch (error) {
    if (error.code === "ENOENT") return { existed: false, value: {} };
    throw new ThemeSkillError(
      "TRAE_SETTINGS_INVALID",
      "隔离配置的 settings.json 不是有效 JSON；为避免破坏配置已停止。",
      { settingsPath, cause: error.message },
    );
  }
}

async function writeSettings(settingsPath, value) {
  await mkdir(dirname(settingsPath), { recursive: true });
  const temporary = `${settingsPath}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await rename(temporary, settingsPath);
}

function cliProfileArguments(userDataDir, extensionsDir) {
  return ["--extensions-dir", extensionsDir, "--user-data-dir", userDataDir];
}

function installedIds(stdout) {
  return String(stdout)
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/@[^@]+$/, ""))
    .filter(Boolean);
}

export function createTraeVsixProvider({
  inspectVsix = defaultInspectVsix,
  packageVsix = defaultPackageVsix,
  runCli = defaultRunCli,
} = {}) {
  async function discover({ appId, appPath = null }) {
    requireAppId(appId);
    const installation = await readInstallation(appPath);
    return normalized({
      appId,
      ...installation,
      supported: installation.productVersion === VERIFIED_PRODUCT_VERSION,
      verifiedVersion: VERIFIED_PRODUCT_VERSION,
    });
  }

  async function inspect({ appId, themeFile }) {
    requireAppId(appId);
    if (!themeFile) {
      throw new ThemeSkillError("CLI_FLAG_REQUIRED", "inspect 需要 Trae VSIX 主题文件。");
    }
    const data = await inspectVsix(resolve(themeFile));
    return normalized(data);
  }

  async function listExtensions(installation, userDataDir, extensionsDir) {
    const result = requireCliSuccess(
      await runCli({
        ...installation,
        args: ["--list-extensions", "--show-versions", ...cliProfileArguments(userDataDir, extensionsDir)],
      }),
      "list-extensions",
    );
    return { result, ids: installedIds(result.stdout) };
  }

  return {
    id: "trae-vsix",
    version: PROVIDER_VERSION,
    discover,
    inspect,

    async prepare({ projectDir, outputFile }) {
      const output = await packageVsix({ projectDir, outputFile });
      return normalized({ output }, { output });
    },

    async apply({ appId, themeFile, appPath, userDataDir, extensionsDir }) {
      requireAppId(appId);
      const isolated = requireIsolation(userDataDir, extensionsDir);
      const installation = (await discover({ appId, appPath })).data;
      if (!installation.supported) {
        throw new ThemeSkillError(
          "TRAE_VERSION_UNVERIFIED",
          `仅验证 TRAE SOLO CN ${VERIFIED_PRODUCT_VERSION}，当前版本为 ${installation.productVersion ?? "unknown"}。`,
        );
      }
      const packageInfo = (await inspect({ appId, themeFile })).data;
      const settingsPath = join(isolated.userDataDir, "User", "settings.json");
      const settings = await readSettings(settingsPath);
      const hadColorTheme = Object.hasOwn(settings.value, "workbench.colorTheme");
      const restoreState = {
        appId,
        appPath: installation.appPath,
        cliScript: installation.cliScript,
        userDataDir: isolated.userDataDir,
        extensionsDir: isolated.extensionsDir,
        settingsPath,
        settingsExisted: settings.existed,
        hadColorTheme,
        originalColorTheme: hadColorTheme ? settings.value["workbench.colorTheme"] : null,
        extensionId: packageInfo.extensionId,
        themeLabel: packageInfo.themeLabel,
      };
      const installed = requireCliSuccess(
        await runCli({
          ...installation,
          args: [
            "--install-extension",
            resolve(themeFile),
            "--force",
            ...cliProfileArguments(isolated.userDataDir, isolated.extensionsDir),
          ],
        }),
        "install-extension",
      );
      try {
        await writeSettings(settingsPath, {
          ...settings.value,
          "workbench.colorTheme": packageInfo.themeLabel,
        });
      } catch (error) {
        await runCli({
          ...installation,
          args: [
            "--uninstall-extension",
            packageInfo.extensionId,
            ...cliProfileArguments(isolated.userDataDir, isolated.extensionsDir),
          ],
        });
        throw error;
      }
      return normalized(
        { extensionId: packageInfo.extensionId, themeLabel: packageInfo.themeLabel, restoreState },
        { install: installed, packageInfo },
      );
    },

    async verify({ appId, themeFile, appPath, userDataDir, extensionsDir }) {
      requireAppId(appId);
      const isolated = requireIsolation(userDataDir, extensionsDir);
      const installation = (await discover({ appId, appPath })).data;
      const packageInfo = (await inspect({ appId, themeFile })).data;
      const listed = await listExtensions(installation, isolated.userDataDir, isolated.extensionsDir);
      const settingsPath = join(isolated.userDataDir, "User", "settings.json");
      const settings = await readSettings(settingsPath);
      const installed = listed.ids.includes(packageInfo.extensionId);
      const selected = settings.value["workbench.colorTheme"] === packageInfo.themeLabel;
      if (!installed || !selected || installation.productVersion !== VERIFIED_PRODUCT_VERSION) {
        throw new ThemeSkillError(
          "TRAE_VERIFY_FAILED",
          "Trae 主题扩展安装状态、主题设置或产品版本验证失败。",
          { installed, selected, productVersion: installation.productVersion },
        );
      }
      return normalized(
        {
          installed,
          selected,
          productVersion: installation.productVersion,
          extensionId: packageInfo.extensionId,
          themeLabel: packageInfo.themeLabel,
          visibleVerificationRequired: true,
        },
        { list: listed.result, settings: settings.value },
      );
    },

    async restore({ providerState }) {
      if (!providerState?.appPath || !providerState?.userDataDir || !providerState?.extensionsDir) {
        throw new ThemeSkillError(
          "TRAE_RESTORE_STATE_REQUIRED",
          "Trae restore 需要 receipt 中完整的 Provider 状态。",
        );
      }
      const installation = await readInstallation(providerState.appPath);
      const settings = await readSettings(providerState.settingsPath);
      const restoredSettings = { ...settings.value };
      if (providerState.hadColorTheme) {
        restoredSettings["workbench.colorTheme"] = providerState.originalColorTheme;
      } else {
        delete restoredSettings["workbench.colorTheme"];
      }
      await writeSettings(providerState.settingsPath, restoredSettings);

      const listed = await listExtensions(
        installation,
        providerState.userDataDir,
        providerState.extensionsDir,
      );
      let uninstall = null;
      if (listed.ids.includes(providerState.extensionId)) {
        uninstall = requireCliSuccess(
          await runCli({
            ...installation,
            args: [
              "--uninstall-extension",
              providerState.extensionId,
              ...cliProfileArguments(providerState.userDataDir, providerState.extensionsDir),
            ],
          }),
          "uninstall-extension",
        );
      }
      return normalized(
        {
          restored: true,
          extensionRemoved: uninstall !== null,
          settingRestored: true,
          extensionId: providerState.extensionId,
        },
        { list: listed.result, uninstall },
      );
    },
  };
}
