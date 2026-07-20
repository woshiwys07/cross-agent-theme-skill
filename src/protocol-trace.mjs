import { ThemeSkillError } from "./errors.mjs";

const MUTATIONS = new Set(["qualification-applied", "repair-started", "final-applied"]);
const TERMINALS = new Set(["delivered-active", "delivered-restored", "blocked-before-mutation"]);
const PREREQUISITES = [
  "capability-check-passed",
  "theme-ready",
  "target-researched",
  "paint-stack-mapped",
  "contracts-built",
  "prepared",
  "inspected",
  "approval-granted",
];
const KNOWN_EVENTS = new Set([
  ...PREREQUISITES,
  "reference-image-regenerated",
  "research-required",
  "closed-canvas-detected",
  "approval-revoked",
  "qualification-applied",
  "qualification-verified",
  "restore-passed",
  "restore-failed",
  "repair-started",
  "repeated-restore-passed",
  "final-applied",
  "final-verified",
  ...TERMINALS,
]);

function error(code, index, message) {
  return { code, path: `$.events[${index}]`, message };
}

export function validateProtocolTrace(trace) {
  if (trace?.schemaVersion !== 1 || !Array.isArray(trace?.events)) {
    return {
      valid: false,
      errors: [error("TRACE_INVALID", 0, "trace 必须使用 schemaVersion 1 和 events 数组。")],
      attempts: 0,
      terminal: null,
    };
  }

  const errors = [];
  let approved = false;
  let approvalRevoked = false;
  let mutationOccurred = false;
  let attempts = 0;
  let currentRound = null;
  let restorePending = false;
  let repairRequired = false;
  let repairEligible = false;
  let qualificationPassed = false;
  let failureObserved = false;
  let failureRestored = false;
  let halted = false;
  let repeatedRestore = false;
  let finalApplied = false;
  let finalVerified = false;
  let terminal = null;
  let terminalSeen = false;
  let prerequisiteIndex = 0;
  let prerequisiteOrderInvalid = false;
  const seenPrerequisites = new Set();
  let researchRequiredSeen = false;
  let targetState = "original";
  let finalMutationUnrestored = false;
  let repeatedRestoreCount = 0;
  let finalApplyCount = 0;
  let finalVerifyCount = 0;
  let closedCanvasSeen = false;

  const prerequisitesComplete = () => (
    prerequisiteIndex === PREREQUISITES.length && !prerequisiteOrderInvalid
  );

  const requirePrerequisites = (index) => {
    if (!prerequisitesComplete()) {
      errors.push(error(
        "PREREQUISITES_INCOMPLETE",
        index,
        "修改或交付前必须按顺序完成完整执行前置。",
      ));
      return false;
    }
    return true;
  };

  trace.events.forEach((event, index) => {
    const type = event?.type;

    if (!KNOWN_EVENTS.has(type)) {
      errors.push(error("UNKNOWN_EVENT_TYPE", index, "trace 包含未知事件类型。"));
      return;
    }

    if (closedCanvasSeen && type !== "blocked-before-mutation") {
      errors.push(error(
        "EVENT_AFTER_CLOSED_CANVAS",
        index,
        "closed-canvas-detected 后只能立即记录 blocked-before-mutation。",
      ));
      return;
    }

    if (type === "research-required") researchRequiredSeen = true;

    if (type === "closed-canvas-detected") {
      if (!seenPrerequisites.has("target-researched")) {
        errors.push(error(
          "CLOSED_CANVAS_BEFORE_RESEARCH",
          index,
          "closed-canvas-detected 必须在 target-researched 后记录。",
        ));
      }
      if (mutationOccurred) {
        errors.push(error(
          "CLOSED_CANVAS_AFTER_MUTATION",
          index,
          "发生修改后不得再进入 closed-canvas 修改前阻断分支。",
        ));
      }
      closedCanvasSeen = true;
    }

    if (PREREQUISITES.includes(type)) {
      if (seenPrerequisites.has(type)) {
        prerequisiteOrderInvalid = true;
        errors.push(error("PREREQUISITE_DUPLICATE", index, "执行前置事件不得重复。"));
      } else if (type === PREREQUISITES[prerequisiteIndex]) {
        seenPrerequisites.add(type);
        prerequisiteIndex += 1;
      } else if (
        type === "target-researched" &&
        researchRequiredSeen &&
        prerequisiteIndex === 1
      ) {
        // closed-canvas 等只读研究分支可在没有主题产物时提前阻断，不能继续到修改。
        seenPrerequisites.add(type);
      } else {
        seenPrerequisites.add(type);
        prerequisiteOrderInvalid = true;
        errors.push(error("PREREQUISITE_ORDER_INVALID", index, "执行前置事件重复、缺失或乱序。"));
      }
    }

    if (halted) {
      if (MUTATIONS.has(type)) {
        errors.push(error("MUTATION_AFTER_RESTORE_FAILURE", index, "恢复失败后禁止继续修改。"));
      }
      if (type === "delivered-restored") {
        errors.push(error("DELIVERY_WITHOUT_RESTORE", index, "没有成功恢复，不能声明 restored-after-failure。"));
      }
      errors.push(error("EVENT_AFTER_RESTORE_FAILURE", index, "恢复失败后 trace 已停止。"));
      return;
    }

    if (terminalSeen) {
      if (TERMINALS.has(type)) {
        errors.push(error("MULTIPLE_TERMINALS", index, "终态必须唯一。"));
      }
      errors.push(error("EVENT_AFTER_TERMINAL", index, "终态后不允许再记录事件。"));
      return;
    }

    if (approvalRevoked && type !== "blocked-before-mutation") {
      if (type === "approval-granted") {
        errors.push(error("APPROVAL_REGRANT_FORBIDDEN", index, "撤销的授权不能重新授予。"));
      }
      if (MUTATIONS.has(type)) {
        errors.push(error("MUTATION_BEFORE_APPROVAL", index, "授权撤销后禁止修改。"));
      }
      errors.push(error("EVENT_AFTER_APPROVAL_REVOKED", index, "撤权后只能无修改地阻断收束。"));
      return;
    }

    if (type === "approval-granted") approved = true;
    if (type === "approval-revoked") {
      approved = false;
      approvalRevoked = true;
    }

    if (MUTATIONS.has(type)) mutationOccurred = true;
    if (MUTATIONS.has(type) && !approved) {
      errors.push(error("MUTATION_BEFORE_APPROVAL", index, "修改发生在授权之前。"));
    }
    if (MUTATIONS.has(type)) requirePrerequisites(index);

    if (type === "qualification-applied") {
      targetState = "modified";
      attempts += 1;
      const attemptValid = Number.isInteger(event.attempt) && event.attempt === attempts;
      if (!attemptValid) {
        errors.push(error("INVALID_ATTEMPT_SEQUENCE", index, "attempt 必须从 1 开始连续递增。"));
      }
      if (attempts > 3) {
        errors.push(error("ATTEMPT_LIMIT_EXCEEDED", index, "资格尝试超过三轮。"));
      }
      if (currentRound?.awaitingVerify) {
        errors.push(error("APPLY_BEFORE_VERIFY", index, "当前轮必须先完成资格验证。"));
      }
      if (restorePending) {
        errors.push(error("APPLY_BEFORE_RESTORE", index, "上一轮尚待恢复。"));
      }
      if (repairRequired) {
        errors.push(error("APPLY_BEFORE_REPAIR", index, "失败恢复后必须先开始修复。"));
      }
      if (qualificationPassed) {
        errors.push(error("QUALIFICATION_AFTER_PASS", index, "资格通过后不得开始新的资格轮次。"));
      }
      currentRound = { number: attempts, awaitingVerify: true, verified: false };
      qualificationPassed = false;
    }

    if (type === "qualification-verified") {
      if (!currentRound) {
        errors.push(error("VERIFY_WITHOUT_APPLY", index, "资格验证前没有资格应用。"));
      } else {
        const duplicate = currentRound.verified;
        const attemptMatches = Number.isInteger(event.attempt) && event.attempt === currentRound.number;
        if (!attemptMatches) {
          errors.push(error("VERIFY_ATTEMPT_MISMATCH", index, "验证 attempt 必须匹配当前应用。"));
        }
        if (typeof event.passed !== "boolean") {
          errors.push(error("INVALID_QUALIFICATION_RESULT", index, "qualification-verified.passed 必须是 boolean。"));
        }
        if (duplicate) {
          errors.push(error("DUPLICATE_QUALIFICATION_VERIFY", index, "每轮只允许一次资格验证。"));
        } else {
          currentRound.verified = true;
          currentRound.awaitingVerify = false;
        }
        if (!duplicate && attemptMatches && typeof event.passed === "boolean") {
          restorePending = true;
          if (event.passed) {
            qualificationPassed = true;
          } else {
            failureObserved = true;
            repairRequired = true;
          }
        }
      }
    }

    if (type === "restore-passed") {
      if (!restorePending) {
        errors.push(error("RESTORE_WITHOUT_PENDING", index, "没有待恢复状态。"));
      } else {
        targetState = "original";
        finalMutationUnrestored = false;
        restorePending = false;
        if (repairRequired) {
          repairEligible = true;
          failureRestored = true;
        }
      }
    }

    if (type === "restore-failed") {
      if (!restorePending) {
        errors.push(error("RESTORE_WITHOUT_PENDING", index, "没有待恢复状态。"));
      }
      targetState = "unknown";
      halted = true;
    }

    if (type === "repair-started") {
      if (!repairEligible) {
        errors.push(error("REPAIR_BEFORE_RESTORE", index, "修复前必须先恢复失败轮次。"));
      } else {
        repairEligible = false;
        repairRequired = false;
      }
    }

    if (type === "repeated-restore-passed") {
      repeatedRestoreCount += 1;
      if (repeatedRestoreCount > 1) {
        errors.push(error("DUPLICATE_REPEATED_RESTORE", index, "重复恢复通过事件只能记录一次。"));
      }
      if (restorePending || !qualificationPassed) {
        errors.push(error("REPEATED_RESTORE_BEFORE_QUALIFICATION", index, "重复恢复前必须完成资格验证和恢复。"));
      } else {
        repeatedRestore = true;
      }
    }

    if (type === "final-applied") {
      finalApplyCount += 1;
      if (finalApplyCount > 1) {
        errors.push(error("DUPLICATE_FINAL_APPLY", index, "最终应用事件只能记录一次。"));
      }
      if (!qualificationPassed) {
        errors.push(error("FINAL_APPLY_WITHOUT_QUALIFICATION", index, "最终应用前必须有当前轮明确资格通过。"));
      }
      if (!repeatedRestore) {
        errors.push(error("FINAL_APPLY_BEFORE_REPEATED_RESTORE", index, "最终应用前必须完成重复恢复。"));
      }
      targetState = "modified";
      finalMutationUnrestored = true;
      finalApplied = true;
    }

    if (type === "final-verified") {
      finalVerifyCount += 1;
      if (finalVerifyCount > 1) {
        errors.push(error("DUPLICATE_FINAL_VERIFY", index, "终态验证事件只能记录一次。"));
      }
      if (!finalApplied) {
        errors.push(error("FINAL_VERIFY_BEFORE_APPLY", index, "终态验证前没有最终应用。"));
      } else {
        finalVerified = true;
      }
    }

    if (type === "delivered-active") {
      terminalSeen = true;
      const prerequisitesValid = requirePrerequisites(index);
      if (!finalVerified) {
        errors.push(error("DELIVERY_BEFORE_FINAL_VERIFY", index, "交付前没有终态验证。"));
      }
      if (targetState !== "modified" || !finalMutationUnrestored) {
        errors.push(error("DELIVERY_TARGET_NOT_ACTIVE", index, "活动交付时目标必须保持最终主题状态。"));
      }
      if (finalVerified && prerequisitesValid && targetState === "modified" && finalMutationUnrestored) {
        terminal = "passed-and-active";
      }
    }

    if (type === "delivered-restored") {
      terminalSeen = true;
      const prerequisitesValid = requirePrerequisites(index);
      if (
        !failureObserved ||
        !failureRestored ||
        restorePending ||
        currentRound?.awaitingVerify ||
        qualificationPassed ||
        targetState !== "original" ||
        finalMutationUnrestored
      ) {
        errors.push(error("DELIVERY_WITHOUT_RESTORE", index, "没有成功恢复失败轮次，不能声明 restored-after-failure。"));
      } else if (prerequisitesValid) {
        terminal = "restored-after-failure";
      }
    }

    if (type === "blocked-before-mutation") {
      terminalSeen = true;
      if (mutationOccurred) {
        errors.push(error("BLOCKED_AFTER_MUTATION", index, "发生修改后不能声明修改前阻断。"));
      } else {
        terminal = "blocked-before-mutation";
      }
    }
  });

  return { valid: errors.length === 0, errors, attempts, terminal };
}

export function assertProtocolTrace(trace) {
  const result = validateProtocolTrace(trace);
  if (!result.valid) {
    throw new ThemeSkillError("PROTOCOL_TRACE_INVALID", "自主换肤协议 trace 无效。", result);
  }
  return trace;
}
