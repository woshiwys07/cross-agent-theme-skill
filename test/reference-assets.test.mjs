import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, appendFile, mkdtemp, open, rm, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import * as referenceAssets from "../src/reference-assets.mjs";

const sha256 = (value) => createHash("sha256").update(value).digest("hex");

test("returns verified snapshot metadata for each staged final asset", async () => {
  const root = await mkdtemp(join(tmpdir(), "reference-metadata-"));
  const reference = join(root, "reference.png");
  const hero = join(root, "hero.png");
  const heroBytes = Buffer.from("independently generated hero");
  let staged = null;
  try {
    await writeFile(reference, "private reference");
    await writeFile(hero, heroBytes);
    staged = await referenceAssets.stageDistinctReferenceAssets({
      referencePath: reference,
      finalAssets: [{ role: "hero", path: hero }],
    });

    assert.deepEqual(staged.assets.map(({ role, name, mediaType, size, sha256: hash }) => ({
      role, name, mediaType, size, sha256: hash,
    })), [{
      role: "hero",
      name: "hero.png",
      mediaType: "image/png",
      size: heroBytes.length,
      sha256: sha256(heroBytes),
    }]);
  } finally {
    await staged?.cleanup();
    await rm(root, { recursive: true, force: true });
  }
});

test("writeAll retries short writes until the entire chunk is persisted", async () => {
  assert.equal(typeof referenceAssets.writeAll, "function");
  const written = [];
  const positions = [];
  const handle = {
    async write(buffer, offset, length, position) {
      const bytesWritten = Math.min(3, length);
      written.push(Buffer.from(buffer.subarray(offset, offset + bytesWritten)));
      positions.push(position);
      return { bytesWritten };
    },
  };
  const input = Buffer.from("short-write-must-not-truncate");

  await referenceAssets.writeAll(handle, input, 11);

  assert.deepEqual(Buffer.concat(written), input);
  assert.deepEqual(positions, [11, 14, 17, 20, 23, 26, 29, 32, 35, 38]);
});

test("writeAll rejects a zero-byte write instead of spinning or truncating", async () => {
  assert.equal(typeof referenceAssets.writeAll, "function");
  await assert.rejects(
    referenceAssets.writeAll({ write: async () => ({ bytesWritten: 0 }) }, Buffer.from("data"), 0),
    { code: "REFERENCE_ASSET_WRITE_FAILED" },
  );
});

test("rejects reference or final assets that change while their handles are read", async () => {
  const cases = [
    ["reference-in-place", "reference", async (filename, size) => {
      const handle = await open(filename, "r+");
      try {
        await handle.write(Buffer.alloc(1024, 0x72), 0, 1024, Math.floor(size / 2));
        await handle.sync();
      } finally {
        await handle.close();
      }
    }],
    ["final-truncated", "hero", async (filename) => {
      await truncate(filename, 1024);
    }],
    ["final-grown", "hero", async (filename) => {
      await appendFile(filename, Buffer.alloc(70_000, 0x67));
    }],
  ];

  for (const [name, mutateRole, mutate] of cases) {
    const root = await mkdtemp(join(tmpdir(), `reference-stability-${name}-`));
    const reference = join(root, "reference.png");
    const hero = join(root, "hero.png");
    const size = 200_000;
    let stagingDirectory = null;
    let mutated = false;
    try {
      await writeFile(reference, Buffer.alloc(size, 0x31));
      await writeFile(hero, Buffer.alloc(size, 0x68));
      await assert.rejects(
        referenceAssets.stageDistinctReferenceAssets({
          referencePath: reference,
          finalAssets: [{ role: "hero", path: hero }],
        }, {
          createStagingDirectory: async (prefix) => {
            stagingDirectory = await mkdtemp(prefix);
            return stagingDirectory;
          },
          afterReadChunk: async ({ role }) => {
            if (mutated || role !== mutateRole) return;
            mutated = true;
            await mutate(role === "reference" ? reference : hero, size);
          },
        }),
        { code: "REFERENCE_ASSET_CHANGED_DURING_READ" },
        name,
      );
      assert.equal(mutated, true, name);
      assert.ok(stagingDirectory, name);
      await assert.rejects(access(stagingDirectory), { code: "ENOENT" });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }
});

test("rehashes each closed staged file and rejects post-write corruption", async () => {
  const root = await mkdtemp(join(tmpdir(), "reference-rehash-"));
  const reference = join(root, "reference.png");
  const hero = join(root, "hero.png");
  let stagingDirectory = null;
  try {
    await writeFile(reference, "private reference");
    await writeFile(hero, "valid generated hero");
    await assert.rejects(
      referenceAssets.stageDistinctReferenceAssets({
        referencePath: reference,
        finalAssets: [{ role: "hero", path: hero }],
      }, {
        createStagingDirectory: async (prefix) => {
          stagingDirectory = await mkdtemp(prefix);
          return stagingDirectory;
        },
        afterStagedFileClosed: async ({ path }) => {
          await writeFile(path, "corrupted after close");
        },
      }),
      { code: "REFERENCE_ASSET_STAGING_MISMATCH" },
    );
    await assert.rejects(access(stagingDirectory), { code: "ENOENT" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("cleanup retries removal after a transient failure and only then marks itself complete", async () => {
  const root = await mkdtemp(join(tmpdir(), "reference-cleanup-retry-"));
  const reference = join(root, "reference.png");
  const hero = join(root, "hero.png");
  let attempts = 0;
  let staged = null;
  try {
    await writeFile(reference, "private reference");
    await writeFile(hero, "valid generated hero");
    staged = await referenceAssets.stageDistinctReferenceAssets({
      referencePath: reference,
      finalAssets: [{ role: "hero", path: hero }],
    }, {
      removeDirectory: async (path, options) => {
        attempts += 1;
        if (attempts === 1) throw Object.assign(new Error("transient remove failure"), { code: "EBUSY" });
        return rm(path, options);
      },
    });

    await assert.rejects(staged.cleanup(), { code: "EBUSY" });
    await access(staged.directory);
    await staged.cleanup();
    assert.equal(attempts, 2);
    await assert.rejects(access(staged.directory), { code: "ENOENT" });
  } finally {
    await rm(staged?.directory ?? join(root, "missing"), { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
});
