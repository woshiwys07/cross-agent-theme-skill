import { ThemeSkillError } from "./errors.mjs";

const MUTATIONS = new Set(["qualification-applied", "final-applied"]);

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
  let restoreRequired = false;
  let restoreFailed = false;
  let repeatedRestore = false;
  let finalApplied = false;
  let finalVerified = false;
  let terminal = null;
  let attempts = 0;

  trace.events.forEach((event, index) => {
    const type = event?.type;
    if (type === "approval-granted") approved = true;
    if (type === "approval-revoked") approved = false;

    if (MUTATIONS.has(type) && !approved) {
      errors.push(error("MUTATION_BEFORE_APPROVAL", index, "修改发生在授权之前。"));
    }
    if (MUTATIONS.has(type) && restoreFailed) {
      errors.push(error("MUTATION_AFTER_RESTORE_FAILURE", index, "恢复失败后禁止继续修改。"));
    }

    if (type === "qualification-applied") {
      attempts = Math.max(attempts, Number(event.attempt) || 0);
      if (attempts > 3) {
        errors.push(error("ATTEMPT_LIMIT_EXCEEDED", index, "资格尝试超过三轮。"));
      }
      if (restoreRequired) {
        errors.push(error("APPLY_BEFORE_RESTORE", index, "上一轮失败尚未恢复。"));
      }
    }
    if (type === "qualification-verified" && event.passed === false) restoreRequired = true;
    if (type === "restore-passed") restoreRequired = false;
    if (type === "restore-failed") restoreFailed = true;
    if (type === "repair-started" && restoreRequired) {
      errors.push(error("REPAIR_BEFORE_RESTORE", index, "失败后必须先恢复并验证原版。"));
    }

    if (type === "repeated-restore-passed") repeatedRestore = true;
    if (type === "final-applied") {
      finalApplied = true;
      if (!repeatedRestore) {
        errors.push(error("FINAL_APPLY_BEFORE_REPEATED_RESTORE", index, "最终应用前必须完成重复恢复。"));
      }
    }
    if (type === "final-verified") {
      finalVerified = true;
      if (!finalApplied) {
        errors.push(error("FINAL_VERIFY_BEFORE_APPLY", index, "终态验证前没有最终应用。"));
      }
    }
    if (type === "delivered-active") {
      if (!finalVerified) {
        errors.push(error("DELIVERY_BEFORE_FINAL_VERIFY", index, "交付前没有终态验证。"));
      } else {
        terminal = "passed-and-active";
      }
    }
    if (type === "delivered-restored") {
      if (restoreFailed || restoreRequired) {
        errors.push(error("DELIVERY_WITHOUT_RESTORE", index, "没有成功恢复，不能声明 restored-after-failure。"));
      } else {
        terminal = "restored-after-failure";
      }
    }
    if (type === "blocked-before-mutation") terminal = "blocked-before-mutation";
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
