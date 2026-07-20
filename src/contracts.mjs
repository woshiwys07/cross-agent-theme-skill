import { readFile, readFileSync } from "node:fs";
import { promisify } from "node:util";

import Ajv2020 from "ajv/dist/2020.js";

import { validateAcceptanceReportSemantics } from "./acceptance-report-semantics.mjs";
import { ThemeSkillError } from "./errors.mjs";

const readFileAsync = promisify(readFile);

export const CONTRACT_KINDS = Object.freeze([
  "theme-brief", "target-research", "target-map", "coverage-contract", "acceptance-report",
]);

const ajv = new Ajv2020({ allErrors: true, strict: false });
const validators = Object.fromEntries(CONTRACT_KINDS.map((kind) => {
  const schema = JSON.parse(readFileSync(new URL(`../contracts/${kind}.schema.json`, import.meta.url), "utf8"));
  return [kind, ajv.compile(schema)];
}));

function requireKind(kind) {
  if (!CONTRACT_KINDS.includes(kind)) {
    throw new ThemeSkillError("CONTRACT_KIND_UNKNOWN", `未知合同类型：${kind}`, { kind });
  }
}

export function validateContract(kind, value) {
  requireKind(kind);
  const validator = validators[kind];
  const valid = validator(value);
  const errors = (validator.errors ?? []).map((entry) => ({
    path: entry.keyword === "required"
      ? `$${entry.instancePath}.${entry.params.missingProperty}`
      : `$${entry.instancePath || ""}`,
    message: `${entry.instancePath || "$"} ${entry.message}`,
  }));
  if (kind === "acceptance-report") {
    errors.push(...validateAcceptanceReportSemantics(value));
  }
  return { valid: valid === true && errors.length === 0, errors };
}

export function assertContract(kind, value) {
  const result = validateContract(kind, value);
  if (!result.valid) {
    throw new ThemeSkillError("CONTRACT_INVALID", `${kind} 合同验证失败。`, result);
  }
  return value;
}

export async function readAndValidateContract(kind, filename) {
  const document = JSON.parse(await readFileAsync(filename, "utf8"));
  if (Object.hasOwn(document, kind) && document[kind]?.schemaVersion === 1) {
    return assertContract(kind, document[kind]);
  }
  return assertContract(kind, document);
}
