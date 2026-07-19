import assert from "node:assert/strict";
import test from "node:test";

import { loadRegistry, resolveSoftware } from "../src/registry.mjs";

test("resolves WorkBuddy by Chinese alias", async () => {
  const registry = await loadRegistry(
    new URL("../registry/software.json", import.meta.url),
  );

  assert.equal(resolveSoftware(registry, "腾讯云代码助手").softwareId, "workbuddy");
});

test("resolves aliases without depending on case or outer whitespace", async () => {
  const registry = await loadRegistry(
    new URL("../registry/software.json", import.meta.url),
  );

  assert.equal(resolveSoftware(registry, "  WORKBUDDY  ").softwareId, "workbuddy");
});

test("does not invent unsupported software", async () => {
  const registry = await loadRegistry(
    new URL("../registry/software.json", import.meta.url),
  );

  assert.throws(() => resolveSoftware(registry, "photoshop"), {
    code: "TARGET_NOT_FOUND",
  });
});

test("rejects an invalid registry schema", async () => {
  const registry = new URL("fixtures/invalid-registry.json", import.meta.url);

  await assert.rejects(loadRegistry(registry), { code: "REGISTRY_INVALID" });
});
