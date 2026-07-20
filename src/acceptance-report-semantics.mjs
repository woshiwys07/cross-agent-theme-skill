const PAGES = [
  "welcome", "conversation", "long-conversation", "table", "code", "quote", "menu",
  "modal", "settings",
];
const INTERACTION_CHECKS = [
  "input-not-sent", "input-cleared", "focus-ring", "vertical-scroll",
  "horizontal-overflow", "menu", "modal", "settings-navigation",
];
const CONTRAST_RULES = new Map([
  ["body-text", 4.5],
  ["large-text", 3],
  ["non-text", 3],
]);
const TECHNICAL_KEYS = [
  "qualification:compatible",
  "qualification:installed",
  "qualification:theme-id",
  "qualification:style-present",
  "qualification:missing-empty",
  "qualification:warnings-clear",
  "qualification:no-horizontal-overflow",
  "restore:original-restored",
  "restore:renderer-restored",
  "repeated-restore:idempotent-restored",
  "repeated-restore:renderer-restored",
  "final-apply:applied",
  "final-verify:full-matrix",
  "final-active:theme-active",
];
const RESTORED_TECHNICAL_KEYS = [
  "restore:original-restored",
  "restore:renderer-restored",
];
const RESULT_KEYS = {
  technical: (item) => `${item?.phase}:${item?.check}`,
  visual: (item) => `${item?.phase}:${item?.page}`,
  interaction: (item) => `${item?.phase}:${item?.check}`,
  contrast: (item) => `${item?.phase}:${item?.page}:${item?.category}`,
};

function issue(code, path, message) {
  return { code, path, message };
}

const CANONICAL_ARTIFACT_PATH = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?(?:\/[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?)*$/;

function canonicalArtifactPath(value) {
  return typeof value === "string" && CANONICAL_ARTIFACT_PATH.test(value) ? value : null;
}

function isNonblank(value) {
  return typeof value === "string" && value.replace(/[\s\p{Cf}]/gu, "").length > 0;
}

function expectedActiveKeys(kind) {
  if (kind === "technical") return TECHNICAL_KEYS;
  if (kind === "visual") {
    return ["qualification", "final"].flatMap((phase) => (
      PAGES.map((page) => `${phase}:${page}`)
    ));
  }
  if (kind === "interaction") {
    return ["qualification", "final"].flatMap((phase) => (
      INTERACTION_CHECKS.map((check) => `${phase}:${check}`)
    ));
  }
  return ["qualification", "final"].flatMap((phase) => (
    PAGES.flatMap((page) => (
      [...CONTRAST_RULES.keys()].map((category) => `${phase}:${page}:${category}`)
    ))
  ));
}

function validateIdentity(report, errors) {
  const required = {
    target: ["software", "os", "version"],
    provider: ["id", "version"],
    theme: ["id", "source"],
  };
  for (const [group, fields] of Object.entries(required)) {
    for (const field of fields) {
      if (!isNonblank(report?.[group]?.[field])) {
        errors.push(issue(
          "ACCEPTANCE_IDENTITY_INVALID",
          `$.${group}.${field}`,
          `${group}.${field} 必须是非空白字符串。`,
        ));
      }
    }
  }
  if (Array.isArray(report?.knownBoundaries)) {
    report.knownBoundaries.forEach((boundary, index) => {
      if (!isNonblank(boundary)) {
        errors.push(issue(
          "ACCEPTANCE_BOUNDARY_INVALID",
          `$.knownBoundaries[${index}]`,
          "knownBoundaries 每项必须是非空白字符串。",
        ));
      }
    });
  }
}

function validateUniqueResultKeys(report, errors) {
  for (const [kind, keyOf] of Object.entries(RESULT_KEYS)) {
    const seen = new Set();
    const items = report?.results?.[kind];
    if (!Array.isArray(items)) continue;
    items.forEach((item, index) => {
      const key = keyOf(item);
      if (seen.has(key)) {
        errors.push(issue(
          "ACCEPTANCE_EVIDENCE_DUPLICATE",
          `$.results.${kind}[${index}]`,
          `${kind} 语义键 ${key} 重复。`,
        ));
      }
      seen.add(key);
    });
  }
}

function validateExactKeys(report, kind, expected, errors) {
  const items = report?.results?.[kind];
  if (!Array.isArray(items)) {
    errors.push(issue(
      "ACCEPTANCE_EVIDENCE_COVERAGE",
      `$.results.${kind}`,
      `${kind} 必须是完整验收数组。`,
    ));
    return;
  }
  const actual = new Set(items.map(RESULT_KEYS[kind]));
  const expectedSet = new Set(expected);
  for (const key of expectedSet) {
    if (!actual.has(key)) {
      errors.push(issue(
        "ACCEPTANCE_EVIDENCE_COVERAGE",
        `$.results.${kind}`,
        `${kind} 缺少 ${key}。`,
      ));
    }
  }
  for (const key of actual) {
    if (!expectedSet.has(key)) {
      errors.push(issue(
        "ACCEPTANCE_EVIDENCE_COVERAGE",
        `$.results.${kind}`,
        `${kind} 包含终态不允许的 ${key}。`,
      ));
    }
  }
}

function validatePassedResults(report, errors) {
  for (const kind of Object.keys(RESULT_KEYS)) {
    const items = report?.results?.[kind];
    if (!Array.isArray(items)) continue;
    items.forEach((item, index) => {
      if (item?.passed !== true) {
        errors.push(issue(
          "ACCEPTANCE_RESULT_FAILED",
          `$.results.${kind}[${index}].passed`,
          "交付终态中的验收结果必须明确 passed:true。",
        ));
      }
      const evidence = kind === "visual" ? item?.screenshot : item?.evidence;
      if (
        !evidence || typeof evidence !== "object" || Array.isArray(evidence) ||
        canonicalArtifactPath(evidence.path) === null || !/^[0-9a-f]{64}$/.test(evidence.sha256 ?? "") ||
        (kind === "visual" && !["image/png", "image/jpeg", "image/webp"].includes(evidence.mediaType))
      ) {
        errors.push(issue(
          "ACCEPTANCE_EVIDENCE_INVALID",
          `$.results.${kind}[${index}].${kind === "visual" ? "screenshot" : "evidence"}`,
          "验收证据必须包含非空 path、SHA-256；视觉证据还必须包含图片 mediaType。",
        ));
      }
    });
  }
}

function validateContrast(report, errors) {
  if (!Array.isArray(report?.results?.contrast)) return;
  report.results.contrast.forEach((item, index) => {
    const threshold = CONTRAST_RULES.get(item?.category);
    if (
      threshold === undefined || item?.threshold !== threshold ||
      !Number.isFinite(item?.ratio) || item.ratio < threshold
    ) {
      errors.push(issue(
        "ACCEPTANCE_CONTRAST_INVALID",
        `$.results.contrast[${index}]`,
        "对比度类别、阈值和实测值不符合固定规则。",
      ));
    }
  });
}

function validateAttempts(report, errors) {
  const attempts = report?.attempts;
  const status = report?.finalStatus;
  if (!Array.isArray(attempts)) return;
  if (status === "blocked-before-mutation") {
    if (attempts.length !== 0) {
      errors.push(issue(
        "ACCEPTANCE_ATTEMPTS_INVALID", "$.attempts",
        "blocked-before-mutation 不得包含资格尝试。",
      ));
    }
    return;
  }
  if (!["passed-and-active", "restored-after-failure"].includes(status)) return;

  let valid = attempts.length >= 2 && attempts.length <= 6 && attempts.length % 2 === 0;
  const verified = [];
  for (let index = 0; index < attempts.length; index += 2) {
    const number = (index / 2) + 1;
    const applied = attempts[index];
    const checked = attempts[index + 1];
    if (
      applied?.type !== "qualification-applied" || applied?.attempt !== number ||
      checked?.type !== "qualification-verified" || checked?.attempt !== number ||
      typeof checked?.passed !== "boolean"
    ) valid = false;
    verified.push(checked?.passed);
  }
  if (status === "passed-and-active") {
    if (verified.at(-1) !== true || verified.slice(0, -1).some((passed) => passed !== false)) {
      valid = false;
    }
  } else if (verified.some((passed) => passed !== false)) {
    valid = false;
  }
  if (!valid) {
    errors.push(issue(
      "ACCEPTANCE_ATTEMPTS_INVALID", "$.attempts",
      "attempts 必须是从 1 开始连续的 applied→verified 成对记录，并符合终态结果。",
    ));
  }
}

function validatePhases(report, expected, errors) {
  for (const [phase, value] of Object.entries(expected)) {
    if (report?.phases?.[phase] !== value) {
      errors.push(issue(
        "ACCEPTANCE_PHASES_INVALID", `$.phases.${phase}`,
        `${phase} 必须为 ${value}。`,
      ));
    }
  }
}

function validateReceipts(report, expected, errors) {
  const receipts = report?.receipts;
  if (!receipts || typeof receipts !== "object" || Array.isArray(receipts)) {
    errors.push(issue("ACCEPTANCE_RECEIPTS_INVALID", "$.receipts", "receipts 必须是对象。"));
    return;
  }
  const actual = Object.keys(receipts).sort();
  const wanted = [...expected].sort();
  if (
    actual.join(",") !== wanted.join(",") ||
    wanted.some((key) => (
      !receipts[key] || typeof receipts[key] !== "object" || Array.isArray(receipts[key]) ||
      canonicalArtifactPath(receipts[key].path) === null || !/^[0-9a-f]{64}$/.test(receipts[key].sha256 ?? "")
    ))
  ) {
    errors.push(issue(
      "ACCEPTANCE_RECEIPTS_INVALID", "$.receipts",
      `receipts 必须精确包含 ${wanted.join(", ")}。`,
    ));
  }
}

function validateArtifactUniqueness(report, errors) {
  const artifacts = [];
  for (const kind of Object.keys(RESULT_KEYS)) {
    const items = report?.results?.[kind];
    if (!Array.isArray(items)) continue;
    items.forEach((item, index) => artifacts.push({
      location: `$.results.${kind}[${index}].${kind === "visual" ? "screenshot" : "evidence"}`,
      value: kind === "visual" ? item?.screenshot : item?.evidence,
    }));
  }
  if (report?.receipts && typeof report.receipts === "object" && !Array.isArray(report.receipts)) {
    Object.entries(report.receipts).forEach(([key, value]) => artifacts.push({
      location: `$.receipts.${key}`,
      value,
    }));
  }
  const paths = new Set();
  const hashes = new Set();
  for (const artifact of artifacts) {
    if (!artifact.value || typeof artifact.value !== "object" || Array.isArray(artifact.value)) {
      continue;
    }
    const canonicalPath = canonicalArtifactPath(artifact.value.path);
    if (artifact.value.path !== undefined && canonicalPath === null) {
      errors.push(issue(
        "ACCEPTANCE_ARTIFACT_PATH_INVALID", `${artifact.location}.path`,
        "artifact path 必须是仅含小写 ASCII 安全片段并使用 / 分隔的 canonical 相对路径。",
      ));
    }
    if (canonicalPath !== null) {
      if (paths.has(canonicalPath)) {
        errors.push(issue(
          "ACCEPTANCE_EVIDENCE_ARTIFACT_DUPLICATE", `${artifact.location}.path`,
          "整份 AcceptanceReport 中每个证据和 receipt 必须使用独立 artifact path。",
        ));
      }
      paths.add(canonicalPath);
    }
    if (/^[0-9a-f]{64}$/.test(artifact.value.sha256 ?? "")) {
      if (hashes.has(artifact.value.sha256)) {
        errors.push(issue(
          "ACCEPTANCE_EVIDENCE_ARTIFACT_DUPLICATE", `${artifact.location}.sha256`,
          "整份 AcceptanceReport 中每个证据和 receipt 必须使用独立 SHA-256 声明。",
        ));
      }
      hashes.add(artifact.value.sha256);
    }
  }
}

function validateActive(report, errors) {
  validatePhases(report, {
    qualification: "passed", restore: "passed", repeatedRestore: "passed", delivery: "passed",
  }, errors);
  for (const kind of Object.keys(RESULT_KEYS)) {
    validateExactKeys(report, kind, expectedActiveKeys(kind), errors);
  }
  validatePassedResults(report, errors);
  validateContrast(report, errors);
  validateReceipts(report, ["apply", "restore", "repeatedRestore", "finalApply", "finalVerify"], errors);
}

function validateRestored(report, errors) {
  validatePhases(report, {
    qualification: "not-passed", restore: "passed", repeatedRestore: "not-run",
    delivery: "not-active",
  }, errors);
  validateExactKeys(report, "technical", RESTORED_TECHNICAL_KEYS, errors);
  for (const kind of ["visual", "interaction", "contrast"]) {
    validateExactKeys(report, kind, [], errors);
  }
  validatePassedResults(report, errors);
  validateReceipts(report, ["apply", "restore"], errors);
}

function validateBlocked(report, errors) {
  validatePhases(report, {
    qualification: "not-run", restore: "not-run", repeatedRestore: "not-run",
    delivery: "not-active",
  }, errors);
  for (const kind of Object.keys(RESULT_KEYS)) validateExactKeys(report, kind, [], errors);
  validateReceipts(report, [], errors);
}

export function validateAcceptanceReportSemantics(report) {
  const errors = [];
  validateIdentity(report, errors);
  validateUniqueResultKeys(report, errors);
  validateArtifactUniqueness(report, errors);
  validateAttempts(report, errors);
  if (report?.finalStatus === "passed-and-active") validateActive(report, errors);
  if (report?.finalStatus === "restored-after-failure") validateRestored(report, errors);
  if (report?.finalStatus === "blocked-before-mutation") validateBlocked(report, errors);
  return errors;
}
