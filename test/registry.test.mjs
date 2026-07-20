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

test("resolves a receipt Provider app id back to its software target", async () => {
  const registry = await loadRegistry(
    new URL("../registry/software.json", import.meta.url),
  );

  assert.equal(resolveSoftware(registry, "traework").softwareId, "trae");
});

test("records the exact TRAE version verified through CodeDrobe traework", async () => {
  const registry = await loadRegistry(
    new URL("../registry/software.json", import.meta.url),
  );

  const trae = resolveSoftware(registry, "  TRAE SOLO CN  ");

  assert.equal(trae.softwareId, "trae");
  assert.deepEqual(trae.providerBindings, [
    { provider: "codedrobe", providerAppId: "traework" },
  ]);
  assert.equal(trae.supportTier, "experimental");
  assert.deepEqual(trae.verifiedVersions, ["0.1.36"]);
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
