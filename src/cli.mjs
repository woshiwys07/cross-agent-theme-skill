import { readFile } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { assertContract, readAndValidateContract } from "./contracts.mjs";
import { ThemeSkillError } from "./errors.mjs";
import { createCodeDrobeProvider } from "./providers/codedrobe.mjs";
import { createTraeVsixProvider } from "./providers/trae-vsix.mjs";
import { createOperationStore } from "./receipts.mjs";
import {
  combineReferenceCleanupError,
  createReferenceAssetSession,
} from "./reference-assets.mjs";
import { loadRegistry, resolveSoftware } from "./registry.mjs";
import {
  createThemeBrief,
  listPresets,
  loadPreset,
} from "./theme-brief.mjs";
import { resolveThemePackAssets } from "./theme-library.mjs";
import { createWorkBuddyThemeProject } from "./theme-project.mjs";
import { createTraeThemeProject } from "./trae-theme-project.mjs";
import { createTraeWorkThemeProject } from "./traework-theme-project.mjs";

const BOOLEAN_FLAGS = new Set(["json", "restart-existing", "approve-restart"]);
const VALUE_FLAGS = new Set([
  "software",
  "theme",
  "preset",
  "description",
  "image",
  "hero-image",
  "texture",
  "output",
  "port",
  "receipt",
  "screenshot",
  "timeout-ms",
  "app-path",
  "user-data-dir",
  "extensions-dir",
  "contract",
  "input",
]);

function parseArguments(argv) {
  const [command, ...tokens] = argv;
  if (!command || command.startsWith("--")) {
    throw new ThemeSkillError("CLI_COMMAND_REQUIRED", "缺少命令。", {
      commands: ["presets", "discover", "prepare", "inspect", "apply", "verify", "restore", "validate-contract"],
    });
  }

  const flags = {};
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!token.startsWith("--")) {
      throw new ThemeSkillError("CLI_UNEXPECTED_ARGUMENT", `无法识别参数“${token}”。`);
    }
    const name = token.slice(2);
    if (BOOLEAN_FLAGS.has(name)) {
      flags[name] = true;
      continue;
    }
    if (!VALUE_FLAGS.has(name)) {
      throw new ThemeSkillError("CLI_UNKNOWN_FLAG", `无法识别参数 --${name}。`);
    }
    const value = tokens[index + 1];
    if (!value || value.startsWith("--")) {
      throw new ThemeSkillError("CLI_FLAG_VALUE_REQUIRED", `参数 --${name} 缺少值。`);
    }
    flags[name] = value;
    index += 1;
  }
  return { command, flags };
}

function failure(error) {
  return {
    exitCode: error instanceof ThemeSkillError ? 2 : 1,
    value: {
      ok: false,
      error: {
        code: error.code ?? "UNEXPECTED_ERROR",
        message: error.message,
        details: error.details ?? null,
      },
    },
  };
}

const codedrobeProvider = createCodeDrobeProvider();
const traeVsixProvider = createTraeVsixProvider();

const DEFAULT_DEPENDENCIES = {
  readAndValidateContract,
  listPresets,
  loadPreset,
  loadRegistry,
  resolveSoftware,
  createThemeBrief,
  resolveThemePackAssets,
  createWorkBuddyThemeProject,
  createTraeThemeProject,
  createTraeWorkThemeProject,
  createOperationStore,
  assertContract,
  createReferenceAssetSession,
  provider: codedrobeProvider,
  providers: {
    codedrobe: codedrobeProvider,
    "trae-vsix": traeVsixProvider,
  },
  registryUrl: new URL("../registry/software.json", import.meta.url),
  runtimeRoot: fileURLToPath(new URL("../runtime/", import.meta.url)),
  readReceipt: async (filename) => JSON.parse(await readFile(filename, "utf8")),
};

function requiredFlag(flags, name) {
  if (!flags[name]) {
    throw new ThemeSkillError("CLI_FLAG_REQUIRED", `命令缺少 --${name}。`);
  }
  return flags[name];
}

function numericFlag(flags, name) {
  if (flags[name] === undefined) return undefined;
  const value = Number.parseInt(flags[name], 10);
  if (!Number.isInteger(value) || value <= 0) {
    throw new ThemeSkillError("CLI_FLAG_INVALID", `--${name} 必须是正整数。`);
  }
  return value;
}

async function resolveTarget(dependencies, softwareQuery, preferredProviderId = null) {
  const registry = await dependencies.loadRegistry(dependencies.registryUrl);
  const software = dependencies.resolveSoftware(registry, softwareQuery);
  const binding = (software.providerBindings ?? []).find((item) => {
    if (preferredProviderId && item.provider !== preferredProviderId) return false;
    return (
      dependencies.provider?.id === item.provider ||
      dependencies.providers?.[item.provider] !== undefined
    );
  });
  const provider = binding
    ? dependencies.provider?.id === binding.provider
      ? dependencies.provider
      : dependencies.providers?.[binding.provider]
    : null;
  if (!binding || !provider) {
    throw new ThemeSkillError(
      "PROVIDER_BINDING_NOT_FOUND",
      `${software.displayName ?? software.softwareId} 没有可用的 Provider 绑定。`,
    );
  }
  return { software, binding, provider, appId: binding.providerAppId };
}

function themeInput(flags) {
  if (flags.preset) {
    if (flags.description || flags.image) {
      throw new ThemeSkillError(
        "THEME_SOURCE_CONFLICT",
        "--preset 不能与 --description 或 --image 同时作为主题来源。",
      );
    }
    return { preset: flags.preset };
  }
  if (flags.image) {
    return {
      imagePath: flags.image,
      ...(flags.description ? { description: flags.description } : {}),
    };
  }
  if (flags.description) return { description: flags.description };
  throw new ThemeSkillError(
    "THEME_SOURCE_REQUIRED",
    "prepare 必须提供 --preset、--description 或 --image 中的一种。",
  );
}

function generatedAssetPath(role, filename) {
  if (filename && typeof filename === "object") return `assets/${filename.name}`;
  const extension = extname(filename).toLocaleLowerCase();
  return `assets/${role}${extension}`;
}

function generatedImageBrief(brief, { heroImage, textureImage }) {
  if (brief?.source?.type !== "image") return brief;
  return {
    ...brief,
    assets: {
      ...brief.assets,
      hero: heroImage ? generatedAssetPath("hero", heroImage) : brief.assets?.hero ?? null,
      texture: textureImage
        ? generatedAssetPath("texture", textureImage)
        : brief.assets?.texture ?? null,
      preview: brief.assets?.preview ?? null,
    },
    source: {
      type: "generated-image",
      palette: brief.source.palette,
      generator: "local-reference-regeneration",
    },
  };
}

export async function runCli(argv, suppliedDependencies = {}) {
  const dependencies = { ...DEFAULT_DEPENDENCIES, ...suppliedDependencies };
  try {
    const { command, flags } = parseArguments(argv);
    if (command === "validate-contract") {
      const kind = requiredFlag(flags, "contract");
      const filename = resolve(requiredFlag(flags, "input"));
      const contract = await dependencies.readAndValidateContract(kind, filename);
      return { exitCode: 0, value: { valid: true, kind, filename, contract } };
    }
    if (command === "presets") {
      const ids = await dependencies.listPresets();
      const value = await Promise.all(ids.map((id) => dependencies.loadPreset(id)));
      return { exitCode: 0, value };
    }
    if (
      command === "apply" &&
      flags["restart-existing"] &&
      !flags["approve-restart"]
    ) {
      throw new ThemeSkillError(
        "APPROVAL_REQUIRED",
        "使用 --restart-existing 时必须同时提供 --approve-restart。",
      );
    }

    if (command === "discover") {
      const { appId, provider } = await resolveTarget(
        dependencies,
        requiredFlag(flags, "software"),
      );
      const value = await provider.discover({
        appId,
        appPath: flags["app-path"] ?? null,
      });
      return { exitCode: 0, value };
    }

    if (command === "prepare") {
      const { appId, provider } = await resolveTarget(
        dependencies,
        requiredFlag(flags, "software"),
      );
      if (!["workbuddy", "trae-solo-cn", "traework"].includes(appId)) {
        throw new ThemeSkillError(
          "TARGET_NOT_IMPLEMENTED",
          "MVP 只实现 WorkBuddy 主题项目生成。",
        );
      }
      let referenceSession = null;
      let prepareError = null;
      try {
        const briefInput = themeInput(flags);
        let paletteBytes = null;
        if (flags.image) {
          referenceSession = await dependencies.createReferenceAssetSession({
            referencePath: flags.image,
          });
          paletteBytes = referenceSession.takeReferenceBytes();
        }
        let brief;
        try {
          const internalBriefInput = { ...briefInput };
          if (paletteBytes) {
            Object.defineProperty(internalBriefInput, "imageBytes", {
              value: paletteBytes,
              enumerable: false,
            });
          }
          brief = await dependencies.createThemeBrief(internalBriefInput);
        } finally {
          paletteBytes?.fill(0);
        }
        let packAssets = null;
        if (brief.source?.preset) {
          try {
            packAssets = await dependencies.resolveThemePackAssets(brief.source.preset);
          } catch (error) {
            if (error.code !== "THEME_PACK_NOT_FOUND") throw error;
          }
        }
        let heroImage = flags["hero-image"] ?? packAssets?.hero ?? null;
        let textureImage = flags.texture ?? packAssets?.texture ?? null;
        let stagedReferenceAssets = null;
        if (brief.source?.type === "image" && brief.source.regenerationRequired === true) {
          if (!heroImage) {
            throw new ThemeSkillError(
              "REFERENCE_IMAGE_REGENERATION_REQUIRED",
              "参考图只能用于提取视觉语言；请先生成安全最终 hero，再通过 --hero-image 传入。",
            );
          }
          dependencies.assertContract("theme-brief", brief);
          const assets = await referenceSession.stageFinalAssets([
            { role: "hero", path: heroImage },
            { role: "texture", path: textureImage },
          ]);
          stagedReferenceAssets = { ...referenceSession, assets };
        }
        if (stagedReferenceAssets) {
          heroImage = stagedReferenceAssets.assets.find((asset) => asset.role === "hero") ?? null;
          textureImage = stagedReferenceAssets.assets.find((asset) => asset.role === "texture") ?? null;
        }
        const generatorBrief = generatedImageBrief(brief, { heroImage, textureImage });
        if (brief.source?.type === "image") {
          dependencies.assertContract("theme-brief", generatorBrief);
        }
        const outputDirectory = resolve(
          flags.output ?? join(dependencies.runtimeRoot, "themes", brief.id),
        );
        let project;
        let themeFile;
        let prepared;
        if (provider.id === "codedrobe" && appId === "workbuddy") {
          project = await dependencies.createWorkBuddyThemeProject({
            brief: generatorBrief,
            outputDir: outputDirectory,
            heroImage,
            textureImage,
          });
          themeFile = join(outputDirectory, `${brief.id}.codedrobe-theme`);
          prepared = await provider.prepare({
            manifestPath: project.manifestPath,
            outputFile: themeFile,
            force: true,
          });
        } else if (provider.id === "codedrobe" && appId === "traework") {
          project = await dependencies.createTraeWorkThemeProject({
            brief: generatorBrief,
            outputDir: outputDirectory,
            heroImage,
            textureImage,
          });
          themeFile = join(outputDirectory, `${brief.id}.codedrobe-theme`);
          prepared = await provider.prepare({
            manifestPath: project.manifestPath,
            outputFile: themeFile,
            force: true,
          });
        } else if (provider.id === "trae-vsix" && appId === "trae-solo-cn") {
          project = await dependencies.createTraeThemeProject({
            brief: generatorBrief,
            outputDir: outputDirectory,
          });
          themeFile = join(outputDirectory, `${brief.id}.vsix`);
          prepared = await provider.prepare({
            projectDir: project.projectDir,
            outputFile: themeFile,
          });
        } else {
          throw new ThemeSkillError("TARGET_NOT_IMPLEMENTED", "目标 Provider 尚未实现主题生成。");
        }
        return {
          exitCode: 0,
          value: { brief, project, themeFile: prepared.data.output, provider: prepared },
        };
      } catch (error) {
        prepareError = error;
        throw error;
      } finally {
        try {
          await referenceSession?.cleanup();
        } catch (cleanupError) {
          if (prepareError) {
            throw combineReferenceCleanupError(cleanupError, prepareError);
          }
          throw cleanupError;
        }
      }
    }

    if (command === "inspect") {
      const { appId, provider } = await resolveTarget(
        dependencies,
        requiredFlag(flags, "software"),
      );
      const value = await provider.inspect({
        appId,
        themeFile: flags.theme ?? null,
        appPath: flags["app-path"] ?? null,
        userDataDir: flags["user-data-dir"] ?? null,
        extensionsDir: flags["extensions-dir"] ?? null,
        port: numericFlag(flags, "port"),
        timeoutMs: numericFlag(flags, "timeout-ms"),
      });
      return { exitCode: 0, value };
    }

    if (command === "verify") {
      const { appId, provider } = await resolveTarget(
        dependencies,
        requiredFlag(flags, "software"),
      );
      const value = await provider.verify({
        appId,
        themeFile: requiredFlag(flags, "theme"),
        appPath: flags["app-path"] ?? null,
        userDataDir: flags["user-data-dir"] ?? null,
        extensionsDir: flags["extensions-dir"] ?? null,
        port: numericFlag(flags, "port"),
        screenshot: flags.screenshot ?? null,
        timeoutMs: numericFlag(flags, "timeout-ms"),
      });
      return { exitCode: 0, value };
    }

    if (command === "apply") {
      const { appId, provider } = await resolveTarget(
        dependencies,
        requiredFlag(flags, "software"),
      );
      const themeFile = requiredFlag(flags, "theme");
      const port = numericFlag(flags, "port");
      const store = dependencies.createOperationStore(
        join(dependencies.runtimeRoot, "operations"),
      );
      const operation = await store.start({
        appId,
        provider: provider.id,
        providerVersion: provider.version,
        port,
        appPath: flags["app-path"] ?? null,
        userDataDir: flags["user-data-dir"] ?? null,
        extensionsDir: flags["extensions-dir"] ?? null,
        themeFile,
      });
      await store.appendLog(operation, { event: "apply-started", appId, themeFile });
      await store.writeWindowsEntries(operation);
      let providerState = null;
      try {
        const applied = await provider.apply({
          appId,
          themeFile,
          port,
          appPath: flags["app-path"] ?? null,
          userDataDir: flags["user-data-dir"] ?? null,
          extensionsDir: flags["extensions-dir"] ?? null,
          restartExisting: flags["restart-existing"] === true,
          approval: { restartExisting: flags["approve-restart"] === true },
        });
        providerState = applied.data.restoreState ?? null;
        const effectivePort = applied.data.port ?? port;
        const screenshot = flags.screenshot ?? join(operation.directory, "applied.png");
        const verification = await provider.verify({
          appId,
          themeFile,
          port: effectivePort,
          appPath: flags["app-path"] ?? null,
          userDataDir: flags["user-data-dir"] ?? null,
          extensionsDir: flags["extensions-dir"] ?? null,
          screenshot,
        });
        await store.appendLog(operation, { event: "apply-verified", verification });
        await store.complete(operation, {
          status: "applied",
          port: effectivePort,
          providerState,
          raw: { applied: applied.raw, verification: verification.raw },
        });
        const entrypoints = await store.writeWindowsEntries(operation);
        return {
          exitCode: 0,
          value: {
            status: "applied",
            receiptPath: operation.receiptPath,
            entrypoints,
            applied,
            verification,
          },
        };
      } catch (error) {
        let restore = null;
        try {
          restore = await provider.restore({ appId, port, providerState });
        } catch (restoreError) {
          restore = { error: restoreError.message };
        }
        await store.complete(operation, {
          status: restore?.error ? "restore-failed" : "failed-restored",
          raw: { error: error.message, restore },
        });
        throw new ThemeSkillError(error.code ?? "APPLY_FAILED", error.message, {
          receiptPath: operation.receiptPath,
          restore,
        });
      }
    }

    if (command === "restore") {
      const receipt = flags.receipt
        ? await dependencies.readReceipt(resolve(flags.receipt))
        : null;
      const softwareQuery = flags.software ?? receipt?.appId;
      if (!softwareQuery) {
        throw new ThemeSkillError(
          "CLI_FLAG_REQUIRED",
          "restore 需要 --receipt 或 --software。",
        );
      }
      const { appId, provider } = await resolveTarget(
        dependencies,
        softwareQuery,
        receipt?.provider ?? null,
      );
      const port = numericFlag(flags, "port") ?? receipt?.port ?? undefined;
      const store = dependencies.createOperationStore(
        join(dependencies.runtimeRoot, "operations"),
      );
      const operation = await store.start({
        appId,
        provider: provider.id,
        providerVersion: provider.version,
        port,
        appPath: receipt?.appPath ?? null,
        userDataDir: receipt?.userDataDir ?? null,
        extensionsDir: receipt?.extensionsDir ?? null,
        themeFile: receipt?.themeFile ?? null,
      });
      await store.appendLog(operation, { event: "restore-started", appId, port });
      try {
        const restored = await provider.restore({
          appId,
          port,
          appPath: receipt?.appPath ?? null,
          userDataDir: receipt?.userDataDir ?? null,
          extensionsDir: receipt?.extensionsDir ?? null,
          providerState: receipt?.providerState ?? null,
        });
        await store.appendLog(operation, {
          event: "restore-completed",
          result: restored.data ?? null,
        });
        await store.complete(operation, { status: "restored", raw: restored.raw });
        return {
          exitCode: 0,
          value: { ...restored, receiptPath: operation.receiptPath },
        };
      } catch (error) {
        await store.appendLog(operation, {
          event: "restore-failed",
          code: error.code ?? null,
          message: error.message,
        });
        await store.complete(operation, {
          status: "restore-failed",
          raw: { code: error.code ?? null, message: error.message },
        });
        throw error;
      }
    }

    throw new ThemeSkillError("CLI_COMMAND_UNKNOWN", `无法识别命令“${command}”。`);
  } catch (error) {
    return failure(error);
  }
}
