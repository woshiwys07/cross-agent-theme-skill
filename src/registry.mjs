import { readFile } from "node:fs/promises";

import { ThemeSkillError } from "./errors.mjs";

function normalizeAlias(value) {
  return String(value).trim().toLocaleLowerCase();
}

export async function loadRegistry(filename) {
  let registry;
  try {
    registry = JSON.parse(await readFile(filename, "utf8"));
  } catch (error) {
    throw new ThemeSkillError(
      "REGISTRY_INVALID",
      "无法读取 Software Registry。",
      { cause: error.message },
    );
  }

  if (registry?.schemaVersion !== 1 || !Array.isArray(registry.software)) {
    throw new ThemeSkillError(
      "REGISTRY_INVALID",
      "Software Registry 必须使用 schemaVersion 1。",
    );
  }

  return registry;
}

export function resolveSoftware(registry, query) {
  const normalized = normalizeAlias(query);
  const matches = registry.software.filter((entry) => {
    const aliases = [
      entry.softwareId,
      entry.displayName,
      ...(entry.aliases ?? []),
      ...(entry.providerBindings ?? []).map((binding) => binding.providerAppId),
    ];
    return aliases.some((alias) => normalizeAlias(alias) === normalized);
  });

  if (matches.length === 0) {
    throw new ThemeSkillError(
      "TARGET_NOT_FOUND",
      `Software Registry 中没有“${query}”的精确匹配。`,
    );
  }

  if (matches.length > 1) {
    throw new ThemeSkillError(
      "TARGET_AMBIGUOUS",
      `“${query}”匹配了多个软件。`,
      { softwareIds: matches.map((entry) => entry.softwareId) },
    );
  }

  return matches[0];
}
