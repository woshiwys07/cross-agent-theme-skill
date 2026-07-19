import * as codedrobeCore from "@codedrobe/core";

import { ThemeSkillError } from "../errors.mjs";

function normalized(core, data, raw = data) {
  return {
    provider: "codedrobe",
    providerVersion: core.VERSION,
    data,
    raw,
  };
}

async function resolveTheme(core, appId, themeFile) {
  const bundle = await core.readThemePackage(themeFile);
  return {
    bundle,
    targetTheme: core.resolveThemeTarget(bundle, appId),
  };
}

async function requirePort(core, adapter, platform, explicitPort) {
  const port = explicitPort ?? (await core.resolveDebugPort(adapter, platform));
  if (!port) {
    throw new ThemeSkillError(
      "PROVIDER_PORT_NOT_FOUND",
      `CodeDrobe 没有找到 ${adapter.id} 的本地 CDP 端口。`,
    );
  }
  return port;
}

export function createCodeDrobeProvider(core = codedrobeCore) {
  return {
    id: "codedrobe",
    version: core.VERSION,

    async discover({ appId, platform = process.platform, appPath = null }) {
      const adapter = core.getAdapter(appId);
      const installation = await core.discoverApp(adapter, platform, appPath);
      const runningPids = await core.findRunningPids(
        adapter,
        platform,
        installation?.executable ?? null,
      );
      const port = await core.resolveDebugPort(adapter, platform);
      const warnings = [];
      if (!installation && runningPids.length > 0) {
        warnings.push("INSTALL_PATH_NOT_FOUND");
      }
      const data = {
        appId,
        displayName: adapter.displayName,
        platform,
        installation,
        runningPids,
        port,
        warnings,
        lastVerified: adapter.lastVerified?.[platform] ?? null,
      };
      return normalized(core, data, data);
    },

    async inspect({
      appId,
      platform = process.platform,
      port: explicitPort,
      themeFile = null,
      timeoutMs = 10_000,
    }) {
      const adapter = core.getAdapter(appId);
      const port = await requirePort(core, adapter, platform, explicitPort);
      const targetTheme = themeFile
        ? (await resolveTheme(core, appId, themeFile)).targetTheme
        : null;
      const probe = await core.probeApp({ adapter, targetTheme, port, timeoutMs });
      const snapshot = await core.snapshotDom({ adapter, port, timeoutMs });
      return normalized(core, { appId, port, probe, snapshot }, { probe, snapshot });
    },

    async prepare({ manifestPath, outputFile, force = false }) {
      const raw = await core.writeThemePackage(manifestPath, outputFile, { force });
      return normalized(core, { output: raw.output, bundle: raw.bundle }, raw);
    },

    async apply({
      appId,
      themeFile,
      platform = process.platform,
      port: explicitPort,
      appPath = null,
      restartExisting = false,
      approval = {},
      launch = true,
      timeoutMs = 15_000,
    }) {
      if (restartExisting && approval.restartExisting !== true) {
        throw new ThemeSkillError(
          "APPROVAL_REQUIRED",
          "重启或结束现有软件进程前需要明确批准。",
        );
      }
      const adapter = core.getAdapter(appId);
      const { targetTheme } = await resolveTheme(core, appId, themeFile);
      const port = explicitPort ?? (await core.resolveDebugPort(adapter, platform)) ?? undefined;
      const raw = await core.applySkin({
        adapter,
        targetTheme,
        port,
        launch,
        appPath,
        restartExisting,
        timeoutMs,
      });
      return normalized(core, {
        appId,
        port: raw.port,
        theme: raw.theme,
        targets: raw.targets,
      }, raw);
    },

    async verify({
      appId,
      themeFile,
      platform = process.platform,
      port: explicitPort,
      screenshot = null,
      timeoutMs = 10_000,
    }) {
      const adapter = core.getAdapter(appId);
      const port = await requirePort(core, adapter, platform, explicitPort);
      const { targetTheme } = await resolveTheme(core, appId, themeFile);
      const targets = await core.verifyTheme({ adapter, targetTheme, port, timeoutMs });
      const screenshotPath = screenshot
        ? await core.captureScreenshot({ adapter, port, timeoutMs, output: screenshot })
        : null;
      return normalized(
        core,
        { appId, port, targets, screenshot: screenshotPath },
        { targets, screenshot: screenshotPath },
      );
    },

    async restore({
      appId,
      platform = process.platform,
      port: explicitPort,
      timeoutMs = 10_000,
    }) {
      const adapter = core.getAdapter(appId);
      const port = explicitPort ?? (await core.resolveDebugPort(adapter, platform)) ?? undefined;
      const raw = await core.restoreSkin({ adapter, port, timeoutMs });
      if (raw.renderer?.restored !== true) {
        throw new ThemeSkillError(
          "PROVIDER_RESTORE_FAILED",
          raw.renderer?.message ?? `${adapter.displayName} 主题恢复未完成。`,
          { appId, port: raw.port ?? port, renderer: raw.renderer ?? null },
        );
      }
      return normalized(core, { appId, port: raw.port, renderer: raw.renderer }, raw);
    },
  };
}
