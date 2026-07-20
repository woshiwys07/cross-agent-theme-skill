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

const CANONICAL_SURFACES = [
  "shell", "sidebar", "workspace", "home", "conversation", "messages", "composer",
  "editor", "code-surface", "overlay", "settings",
];
const CANONICAL_PAGES = [
  "welcome", "conversation", "long-conversation", "table", "code", "quote", "menu",
  "modal", "settings",
];

function semanticIssue(code, path, message) {
  return { code, path, message };
}

function normalizedSet(values) {
  return [...new Set(values)].sort();
}

function sameMembers(left, right) {
  return normalizedSet(left).join("\0") === normalizedSet(right).join("\0");
}

function relativeLuminance(color) {
  if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) return null;
  const channels = color.match(/[0-9a-f]{2}/gi)
    .map((value) => Number.parseInt(value, 16) / 255)
    .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(foreground, background) {
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  if (first === null || second === null) return null;
  return Number(((Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)).toFixed(2));
}

function validateThemeBriefSemantics(value) {
  const errors = [];
  const surface = value?.colors?.surface;
  const rules = [
    ["text", value?.colors?.text, 4.5],
    ["muted", value?.colors?.muted, 4.5],
    ["control", value?.colors?.accent, 3],
    ["focus", value?.colors?.accent, 3],
  ];
  for (const [name, color, threshold] of rules) {
    const actual = contrastRatio(color, surface);
    const declared = value?.contrast?.[name];
    if (actual !== null && Number.isFinite(declared) && (
      actual < threshold || Math.abs(actual - declared) > 0.01
    )) {
      errors.push(semanticIssue(
        "THEME_BRIEF_CONTRAST_INVALID",
        `$.contrast.${name}`,
        `${name} 必须记录其相对 surface 的实际对比度且不低于 ${threshold}:1。`,
      ));
    }
  }
  const assets = value?.assets;
  if (assets && [assets.hero, assets.texture, assets.preview].every((item) => item === null)) {
    const safeIntermediate = (
      value?.source?.type === "image" && value.source.regenerationRequired === true &&
      value?.license?.redistribution === false
    ) || (
      value?.source?.preset && value?.license?.redistribution === false
    );
    if (!safeIntermediate) {
      errors.push(semanticIssue(
        "THEME_BRIEF_ASSETS_INVALID", "$.assets",
        "全空资产只允许用于必须再生成的参考图或无再分发权的旧兼容 preset。",
      ));
    }
  }
  if (value?.source?.type === "image" && value?.license?.redistribution !== false) {
    errors.push(semanticIssue(
      "THEME_BRIEF_LICENSE_INVALID", "$.license.redistribution",
      "参考图来源默认不得声明可再分发。",
    ));
  }
  return errors;
}

function validateTargetResearchSemantics(value) {
  const errors = [];
  const selected = value?.selectedPath;
  if (selected?.status !== value?.status) {
    errors.push(semanticIssue(
      "TARGET_RESEARCH_STATUS_MISMATCH", "$.selectedPath.status",
      "selectedPath.status 必须与顶层 status 一致。",
    ));
  }
  if (Array.isArray(value?.candidates) && selected?.provider) {
    const match = value.candidates.find((candidate) => (
      candidate?.provider === selected.provider && candidate?.status === selected.status
    ));
    if (!match) {
      errors.push(semanticIssue(
        "TARGET_RESEARCH_SELECTION_UNSUPPORTED", "$.selectedPath",
        "selectedPath 必须引用具有相同 provider/status 和证据的候选路径。",
      ));
    }
  }
  if (["verified", "experimental"].includes(value?.status) && selected?.provider === "none") {
    errors.push(semanticIssue(
      "TARGET_RESEARCH_PROVIDER_REQUIRED", "$.selectedPath.provider",
      "verified/experimental 研究结论必须选择具体 Provider。",
    ));
  }
  return errors;
}

function validateTargetMapSemantics(value) {
  const errors = [];
  const surfaces = value?.surfaces && typeof value.surfaces === "object"
    ? Object.entries(value.surfaces)
    : [];
  const mapped = surfaces
    .filter(([, surface]) => ["found", "optional"].includes(surface?.status))
    .map(([name]) => name);
  const covered = value?.paintStack?.coverage?.surfaces;
  if (Array.isArray(covered) && !sameMembers(mapped, covered)) {
    errors.push(semanticIssue(
      "TARGET_MAP_COVERAGE_MISMATCH", "$.paintStack.coverage.surfaces",
      "paintStack.coverage 必须精确列出 found/optional surfaces。",
    ));
  }
  const contexts = new Set(
    Array.isArray(value?.paintStack?.stackingContexts)
      ? value.paintStack.stackingContexts.map((item) => item?.name)
      : [],
  );
  for (const [name, surface] of surfaces) {
    if (surface?.stackingContext && !contexts.has(surface.stackingContext)) {
      errors.push(semanticIssue(
        "TARGET_MAP_STACKING_CONTEXT_UNKNOWN", `$.surfaces.${name}.stackingContext`,
        "surface 引用的 stackingContext 必须在 paintStack 中声明。",
      ));
    }
  }
  const nativeBoundary = value?.renderer?.nativeBoundary;
  if (
    nativeBoundary && nativeBoundary.status !== "none" &&
    Array.isArray(nativeBoundary.details) && nativeBoundary.details.length === 0
  ) {
    errors.push(semanticIssue(
      "TARGET_MAP_NATIVE_BOUNDARY_EMPTY", "$.renderer.nativeBoundary.details",
      "存在或未知的原生边界必须提供说明。",
    ));
  }
  return errors;
}

function validateCoverageContractSemantics(value) {
  const errors = [];
  const contexts = Array.isArray(value?.contexts) ? value.contexts : [];
  const names = contexts.map((context) => context?.name);
  if (names.length !== new Set(names).size || !sameMembers(names, CANONICAL_SURFACES)) {
    errors.push(semanticIssue(
      "COVERAGE_CONTEXTS_INCOMPLETE", "$.contexts",
      "CoverageContract 必须逐一且仅覆盖 11 个 canonical contexts。",
    ));
  }
  contexts.forEach((context, contextIndex) => {
    for (const key of ["required", "recommended"]) {
      const requirements = Array.isArray(context?.[key]) ? context[key] : [];
      const requirementNames = requirements.map((item) => item?.name);
      if (requirementNames.length !== new Set(requirementNames).size) {
        errors.push(semanticIssue(
          "COVERAGE_REQUIREMENT_DUPLICATE",
          `$.contexts[${contextIndex}].${key}`,
          `${key} 中的语义 name 必须唯一。`,
        ));
      }
      requirements.forEach((requirement, requirementIndex) => {
        if (requirement?.surface !== context?.name) {
          errors.push(semanticIssue(
            "COVERAGE_REQUIREMENT_SURFACE_MISMATCH",
            `$.contexts[${contextIndex}].${key}[${requirementIndex}].surface`,
            "Coverage requirement 的 surface 必须与所属 context 一致。",
          ));
        }
      });
    }
  });
  const pages = Array.isArray(value?.pages) ? value.pages : [];
  const pageNames = pages.map((page) => page?.name);
  if (pageNames.length !== new Set(pageNames).size || !sameMembers(pageNames, CANONICAL_PAGES)) {
    errors.push(semanticIssue(
      "COVERAGE_PAGES_INCOMPLETE", "$.pages",
      "CoverageContract 必须逐一且仅覆盖 9 个 canonical pages，不能用 structural surfaces 代替。",
    ));
  }
  pages.forEach((page, pageIndex) => {
    for (const key of ["required", "recommended"]) {
      const requirements = Array.isArray(page?.[key]) ? page[key] : [];
      const requirementNames = requirements.map((item) => item?.name);
      if (requirementNames.length !== new Set(requirementNames).size) {
        errors.push(semanticIssue(
          "COVERAGE_REQUIREMENT_DUPLICATE",
          `$.pages[${pageIndex}].${key}`,
          `${key} 中的语义 name 必须唯一。`,
        ));
      }
    }
  });
  return errors;
}

const SEMANTIC_VALIDATORS = {
  "theme-brief": validateThemeBriefSemantics,
  "target-research": validateTargetResearchSemantics,
  "target-map": validateTargetMapSemantics,
  "coverage-contract": validateCoverageContractSemantics,
  "acceptance-report": validateAcceptanceReportSemantics,
};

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
  errors.push(...SEMANTIC_VALIDATORS[kind](value));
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
