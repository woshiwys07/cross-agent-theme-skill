import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { ThemeSkillError } from "./errors.mjs";
import { createCodeDrobeProvider } from "./providers/codedrobe.mjs";
import { createOperationStore } from "./receipts.mjs";
import { loadRegistry, resolveSoftware } from "./registry.mjs";
import {
  createThemeBrief,
  listPresets,
  loadPreset,
} from "./theme-brief.mjs";
import { createWorkBuddyThemeProject } from "./theme-project.mjs";

const BOOLEAN_FLAGS = new Set(["json", "restart-existing", "approve-restart"]);
const VALUE_FLAGS = new Set([
  "software",
  "theme",
  "preset",
  "description",
  "image",
  "texture",
  "output",
  "port",
  "receipt",
  "screenshot",
  "timeout-ms",
  "app-path",
]);

function parseArguments(argv) {
  const [command, ...tokens] = argv;
  if (!command || command.startsWith("--")) {
    throw new ThemeSkillError("CLI_COMMAND_REQUIRED", "缺少命令。", {
      commands: ["presets", "discover", "prepare", "inspect", "apply", "verify", "restore"],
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

const DEFAULT_DEPENDENCIES = {
  listPresets,
  loadPreset,
  loadRegistry,
  resolveSoftware,
  createThemeBrief,
  createWorkBuddyThemeProject,
  createOperationStore,
  provider: createCodeDrobeProvider(),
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

async function resolveTarget(dependencies, softwareQuery) {
  const registry = await dependencies.loadRegistry(dependencies.registryUrl);
  const software = dependencies.resolveSoftware(registry, softwareQuery);
  const binding = software.providerBindings?.find(
    (item) => item.provider === dependencies.provider.id,
  );
  if (!binding) {
    throw new ThemeSkillError(
      "PROVIDER_BINDING_NOT_FOUND",
      `${software.displayName ?? software.softwareId} 没有 CodeDrobe Provider 绑定。`,
    );
  }
  return { software, appId: binding.providerAppId };
}

function themeInput(flags) {
  if (flags.preset) {
    if (flags.description) {
      throw new ThemeSkillError(
        "THEME_SOURCE_CONFLICT",
        "--preset 不能与 --description 同时使用。",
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

export async function runCli(argv, suppliedDependencies = {}) {
  const dependencies = { ...DEFAULT_DEPENDENCIES, ...suppliedDependencies };
  try {
    const { command, flags } = parseArguments(argv);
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
      const { appId } = await resolveTarget(
        dependencies,
        requiredFlag(flags, "software"),
      );
      const value = await dependencies.provider.discover({
        appId,
        appPath: flags["app-path"] ?? null,
      });
      return { exitCode: 0, value };
    }

    if (command === "prepare") {
      const { appId } = await resolveTarget(
        dependencies,
        requiredFlag(flags, "software"),
      );
      if (appId !== "workbuddy") {
        throw new ThemeSkillError(
          "TARGET_NOT_IMPLEMENTED",
          "MVP 只实现 WorkBuddy 主题项目生成。",
        );
      }
      const brief = await dependencies.createThemeBrief(themeInput(flags));
      const outputDirectory = resolve(
        flags.output ?? join(dependencies.runtimeRoot, "themes", brief.id),
      );
      const project = await dependencies.createWorkBuddyThemeProject({
        brief,
        outputDir: outputDirectory,
        heroImage: flags.image ?? null,
        textureImage: flags.texture ?? null,
      });
      const themeFile = join(outputDirectory, `${brief.id}.codedrobe-theme`);
      const prepared = await dependencies.provider.prepare({
        manifestPath: project.manifestPath,
        outputFile: themeFile,
        force: true,
      });
      return {
        exitCode: 0,
        value: { brief, project, themeFile: prepared.data.output, provider: prepared },
      };
    }

    if (command === "inspect") {
      const { appId } = await resolveTarget(
        dependencies,
        requiredFlag(flags, "software"),
      );
      const value = await dependencies.provider.inspect({
        appId,
        themeFile: flags.theme ?? null,
        port: numericFlag(flags, "port"),
        timeoutMs: numericFlag(flags, "timeout-ms"),
      });
      return { exitCode: 0, value };
    }

    if (command === "verify") {
      const { appId } = await resolveTarget(
        dependencies,
        requiredFlag(flags, "software"),
      );
      const value = await dependencies.provider.verify({
        appId,
        themeFile: requiredFlag(flags, "theme"),
        port: numericFlag(flags, "port"),
        screenshot: flags.screenshot ?? null,
        timeoutMs: numericFlag(flags, "timeout-ms"),
      });
      return { exitCode: 0, value };
    }

    if (command === "apply") {
      const { appId } = await resolveTarget(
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
        provider: dependencies.provider.id,
        providerVersion: dependencies.provider.version,
        port,
        appPath: flags["app-path"] ?? null,
        themeFile,
      });
      await store.appendLog(operation, { event: "apply-started", appId, themeFile });
      await store.writeWindowsEntries(operation);
      try {
        const applied = await dependencies.provider.apply({
          appId,
          themeFile,
          port,
          appPath: flags["app-path"] ?? null,
          restartExisting: flags["restart-existing"] === true,
          approval: { restartExisting: flags["approve-restart"] === true },
        });
        const effectivePort = applied.data.port ?? port;
        const screenshot = flags.screenshot ?? join(operation.directory, "applied.png");
        const verification = await dependencies.provider.verify({
          appId,
          themeFile,
          port: effectivePort,
          screenshot,
        });
        await store.appendLog(operation, { event: "apply-verified", verification });
        await store.complete(operation, {
          status: "applied",
          port: effectivePort,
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
          restore = await dependencies.provider.restore({ appId, port });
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
      const { appId } = await resolveTarget(dependencies, softwareQuery);
      const port = numericFlag(flags, "port") ?? receipt?.port ?? undefined;
      const store = dependencies.createOperationStore(
        join(dependencies.runtimeRoot, "operations"),
      );
      const operation = await store.start({
        appId,
        provider: dependencies.provider.id,
        providerVersion: dependencies.provider.version,
        port,
        themeFile: receipt?.themeFile ?? null,
      });
      await store.appendLog(operation, { event: "restore-started", appId, port });
      try {
        const restored = await dependencies.provider.restore({ appId, port });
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
