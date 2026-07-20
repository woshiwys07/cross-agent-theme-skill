import { createHash } from "node:crypto";

import { ThemeSkillError } from "./errors.mjs";

export const MAX_THEME_ASSET_BYTES = 64 * 1024 * 1024;

const STABLE_STAT_FIELDS = ["dev", "ino", "size", "mtimeNs", "ctimeNs"];

function availableStatValue(value) {
  return value !== undefined && value !== null &&
    !(typeof value === "number" && Number.isNaN(value));
}

export function stableStatsMatch(expected, actual) {
  return STABLE_STAT_FIELDS.every((field) => (
    !availableStatValue(expected?.[field]) || !availableStatValue(actual?.[field]) ||
    Object.is(expected[field], actual[field])
  ));
}

export function fileIdentity(details) {
  if (details?.dev === undefined || details?.ino === undefined || String(details.ino) === "0") {
    return null;
  }
  return `${details.dev}:${details.ino}`;
}

function changedError(code, message, { path, role, expectedSize, actualSize, bytesRead }) {
  return new ThemeSkillError(code, message, {
    role,
    path,
    expectedSize,
    actualSize,
    bytesRead,
  });
}

export function assertBoundedAssetSize(
  size,
  { path, role, maxBytes = MAX_THEME_ASSET_BYTES } = {},
) {
  if (!Number.isSafeInteger(size) || size <= 0 || size > maxBytes) {
    throw new ThemeSkillError(
      "THEME_ASSET_SIZE_INVALID",
      `主题资产必须大于 0 字节且不超过 ${maxBytes} 字节。`,
      { role, path, size, maxBytes },
    );
  }
  return size;
}

export async function writeAll(handle, buffer, position) {
  let offset = 0;
  while (offset < buffer.length) {
    const result = await handle.write(buffer, offset, buffer.length - offset, position + offset);
    const bytesWritten = result?.bytesWritten;
    if (!Number.isInteger(bytesWritten) || bytesWritten <= 0 || bytesWritten > buffer.length - offset) {
      throw new ThemeSkillError(
        "REFERENCE_ASSET_WRITE_FAILED",
        "staging 文件写入未取得进展。",
        { bytesWritten, remaining: buffer.length - offset },
      );
    }
    offset += bytesWritten;
  }
}

export async function readBoundedHandle(handle, {
  path,
  role,
  expectedSize = undefined,
  expectedStat = null,
  destination = null,
  afterReadChunk = null,
  captureBytes = false,
  onCapturedBytes = null,
  maxBytes = MAX_THEME_ASSET_BYTES,
  changedCode = "REFERENCE_ASSET_CHANGED_DURING_READ",
} = {}) {
  const before = await handle.stat({ bigint: true });
  const startingSize = Number(before.size);
  const declaredSize = expectedSize ?? startingSize;
  assertBoundedAssetSize(declaredSize, { path, role, maxBytes });
  if (
    !before.isFile() ||
    startingSize !== declaredSize ||
    (expectedStat && !stableStatsMatch(expectedStat, before))
  ) {
    throw changedError(changedCode, "主题资产在有界读取前发生变化。", {
      path,
      role,
      expectedSize: declaredSize,
      actualSize: startingSize,
      bytesRead: 0,
    });
  }

  const hash = createHash("sha256");
  const buffer = Buffer.allocUnsafe(64 * 1024);
  const captured = captureBytes ? Buffer.alloc(declaredSize) : null;
  let captureTransferred = false;
  try {
    if (captured) onCapturedBytes?.(captured);
    let position = 0;
    while (position < declaredSize) {
      const requested = Math.min(buffer.length, declaredSize - position);
      const { bytesRead } = await handle.read(buffer, 0, requested, position);
      if (!Number.isInteger(bytesRead) || bytesRead <= 0 || bytesRead > requested) {
        const after = await handle.stat({ bigint: true });
        throw changedError(changedCode, "主题资产在达到声明大小前提前结束。", {
          path,
          role,
          expectedSize: declaredSize,
          actualSize: Number(after.size),
          bytesRead: position,
        });
      }
      const chunk = buffer.subarray(0, bytesRead);
      hash.update(chunk);
      if (captured) chunk.copy(captured, position);
      if (destination) await writeAll(destination, chunk, position);
      position += bytesRead;
      await afterReadChunk?.({ role, path, bytesRead: position, expectedSize: declaredSize });
    }

    const probe = Buffer.allocUnsafe(1);
    const probeResult = await handle.read(probe, 0, 1, declaredSize);
    const after = await handle.stat({ bigint: true });
    if (
      probeResult?.bytesRead !== 0 ||
      !stableStatsMatch(before, after) ||
      (expectedStat && !stableStatsMatch(expectedStat, after))
    ) {
      throw changedError(changedCode, "主题资产在有界读取期间增长、缩短或元数据发生变化。", {
        path,
        role,
        expectedSize: declaredSize,
        actualSize: Number(after.size),
        bytesRead: position,
      });
    }

    const result = {
      size: declaredSize,
      sha256: hash.digest("hex"),
      stat: after,
      identity: fileIdentity(after),
      ...(captured ? { bytes: captured } : {}),
    };
    captureTransferred = true;
    return result;
  } finally {
    if (captured && !captureTransferred) captured.fill(0);
  }
}
