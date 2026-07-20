import { createHash, randomUUID } from "node:crypto";
import {
  appendFile,
  mkdir,
  readFile,
  rename,
  writeFile,
} from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_SCRIPT = fileURLToPath(new URL("../scripts/theme.mjs", import.meta.url));

async function writeJsonAtomic(filename, value) {
  await mkdir(dirname(filename), { recursive: true });
  const temporary = `${filename}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await rename(temporary, filename);
}

async function readJson(filename) {
  return JSON.parse(await readFile(filename, "utf8"));
}

async function sha256(filename) {
  if (!filename) return null;
  const hash = createHash("sha256");
  hash.update(await readFile(filename));
  return hash.digest("hex");
}

function cmdQuote(value) {
  return `"${String(value).replaceAll("%", "%%").replaceAll('"', '""')}"`;
}

function entryPathQuote(entryDirectory, filename) {
  const relativePath = relative(entryDirectory, filename);
  if (isAbsolute(relativePath)) return cmdQuote(filename);
  const safePath = relativePath.replaceAll("%", "%%").replaceAll('"', '""');
  return `"%~dp0${safePath}"`;
}

function commandScript(command, successMessage, failureMessage) {
  return [
    command,
    'set "EXIT_CODE=%ERRORLEVEL%"',
    `if "%EXIT_CODE%"=="0" (echo ${successMessage}) else (echo ${failureMessage})`,
    "pause",
    "exit /b %EXIT_CODE%",
  ].join("\r\n");
}

export function createOperationStore(root, options = {}) {
  const storeRoot = resolve(root);
  const nodePath = options.nodePath ?? process.execPath;
  const scriptPath = options.scriptPath ?? DEFAULT_SCRIPT;

  return {
    async start(input) {
      const id = `${new Date().toISOString().replaceAll(/[:.]/g, "-")}-${randomUUID()}`;
      const directory = join(storeRoot, id);
      const operation = {
        id,
        directory,
        receiptPath: join(directory, "receipt.json"),
        logPath: join(directory, "operation.jsonl"),
      };
      await mkdir(storeRoot, { recursive: true });
      await mkdir(directory, { recursive: false });
      await writeJsonAtomic(operation.receiptPath, {
        schemaVersion: 1,
        operationId: id,
        status: "pending",
        startedAt: new Date().toISOString(),
        appId: input.appId,
        provider: input.provider ?? "codedrobe",
        providerVersion: input.providerVersion ?? null,
        port: input.port ?? null,
        appPath: input.appPath ? resolve(input.appPath) : null,
        userDataDir: input.userDataDir ? resolve(input.userDataDir) : null,
        extensionsDir: input.extensionsDir ? resolve(input.extensionsDir) : null,
        themeFile: input.themeFile ? resolve(input.themeFile) : null,
        themeSha256: null,
        raw: null,
        logPath: operation.logPath,
      });
      return operation;
    },

    async appendLog(operation, entry) {
      const line = JSON.stringify({ at: new Date().toISOString(), ...entry });
      await appendFile(operation.logPath, `${line}\n`, "utf8");
    },

    async complete(operation, updates) {
      const current = await readJson(operation.receiptPath);
      const completed = {
        ...current,
        ...updates,
        completedAt: new Date().toISOString(),
        themeSha256: current.themeFile ? await sha256(current.themeFile) : null,
      };
      await writeJsonAtomic(operation.receiptPath, completed);
      return completed;
    },

    async read(receiptPath) {
      return readJson(receiptPath);
    },

    async writeWindowsEntries(operation, overrides = {}) {
      const existingReceipt = await readJson(operation.receiptPath);
      const receipt = {
        ...existingReceipt,
        ...(overrides.appPath ? { appPath: resolve(overrides.appPath) } : {}),
      };
      const enablePath = join(operation.directory, "enable.cmd");
      const restorePath = join(operation.directory, "restore.cmd");
      const scriptReference = entryPathQuote(operation.directory, scriptPath);
      const themeReference = entryPathQuote(operation.directory, receipt.themeFile);
      const receiptReference = entryPathQuote(operation.directory, operation.receiptPath);
      const enableArguments = [
        cmdQuote(nodePath),
        scriptReference,
        "apply",
        "--software",
        cmdQuote(receipt.appId),
        "--theme",
        themeReference,
        "--json",
      ];
      if (receipt.provider === "trae-vsix") {
        if (receipt.appPath) enableArguments.push("--app-path", cmdQuote(receipt.appPath));
        if (receipt.userDataDir) {
          enableArguments.push("--user-data-dir", cmdQuote(receipt.userDataDir));
        }
        if (receipt.extensionsDir) {
          enableArguments.push("--extensions-dir", cmdQuote(receipt.extensionsDir));
        }
      }
      if (receipt.port) enableArguments.push("--port", String(receipt.port));

      const enableCommand = enableArguments.join(" ");
      const enableLines = ["@echo off", "setlocal"];
      if (receipt.port) {
        enableLines.push(
          `powershell.exe -NoProfile -NonInteractive -Command "if (Test-NetConnection 127.0.0.1 -Port ${receipt.port} -InformationLevel Quiet -WarningAction SilentlyContinue) { exit 0 } else { exit 1 }"`,
          "if not errorlevel 1 goto enable_ready",
        );
        if (receipt.appPath) {
          const restartArguments = [
            ...enableArguments,
            "--app-path",
            cmdQuote(receipt.appPath),
            "--restart-existing",
            "--approve-restart",
          ];
          enableLines.push(
            "echo WorkBuddy must restart once to enable local theme access.",
            "echo Save unsent drafts before continuing.",
            'choice /C YN /N /M "Restart WorkBuddy and continue? [Y/N] "',
            "if errorlevel 2 exit /b 2",
            commandScript(
              restartArguments.join(" "),
              "Theme enabled.",
              "Theme enable failed. Review the error above.",
            ),
          );
        } else {
          enableLines.push(
            "echo WorkBuddy theme access is unavailable and no executable path was recorded.",
            "echo Recreate this entry with an explicit --app-path.",
            "pause",
            "exit /b 2",
          );
        }
        enableLines.push(":enable_ready");
      }
      enableLines.push(
        commandScript(
          enableCommand,
          "Theme enabled.",
          "Theme enable failed. Review the error above.",
        ),
      );

      const restoreArguments = [
        cmdQuote(nodePath),
        scriptReference,
        "restore",
        "--receipt",
        receiptReference,
        "--json",
      ];
      const restoreBody = [
        "@echo off",
        "setlocal",
        commandScript(
          restoreArguments.join(" "),
          "Theme restored.",
          "Theme restore failed. Keep this window open and review the error above.",
        ),
      ].join("\r\n");
      await writeFile(enablePath, `${enableLines.join("\r\n")}\r\n`, "utf8");
      await writeFile(restorePath, `${restoreBody}\r\n`, "utf8");

      const updated = {
        ...receipt,
        entrypoints: { enable: enablePath, restore: restorePath },
        restoreCommand: restoreArguments.join(" "),
      };
      await writeJsonAtomic(operation.receiptPath, updated);
      return { enable: enablePath, restore: restorePath };
    },
  };
}
