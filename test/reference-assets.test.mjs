import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, appendFile, mkdtemp, open, readFile, rm, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import * as referenceAssets from "../src/reference-assets.mjs";

const sha256 = (value) => createHash("sha256").update(value).digest("hex");

test("bounded reads reject empty and over-limit assets without reading their contents", async () => {
  assert.equal(typeof referenceAssets.readBoundedHandle, "function");
  const root = await mkdtemp(join(tmpdir(), "reference-bounds-"));
  const empty = join(root, "empty.png");
  const overLimit = join(root, "over-limit.png");
  let emptyHandle = null;
  let overLimitHandle = null;
  try {
    await writeFile(empty, Buffer.alloc(0));
    await writeFile(overLimit, Buffer.alloc(9, 0x68));
    emptyHandle = await open(empty, "r");
    overLimitHandle = await open(overLimit, "r");

    await assert.rejects(
      referenceAssets.readBoundedHandle(emptyHandle, {
        path: empty,
        role: "reference",
        maxBytes: 8,
      }),
      { code: "THEME_ASSET_SIZE_INVALID" },
    );
    await assert.rejects(
      referenceAssets.readBoundedHandle(overLimitHandle, {
        path: overLimit,
        role: "hero",
        maxBytes: 8,
      }),
      { code: "THEME_ASSET_SIZE_INVALID" },
    );
  } finally {
    await emptyHandle?.close();
    await overLimitHandle?.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("bounded reads stop at the declared size and reject a continuously growing source", async () => {
  assert.equal(typeof referenceAssets.readBoundedHandle, "function");
  let requestedBytes = 0;
  let reads = 0;
  const stat = (size) => ({
    dev: 1n,
    ino: 2n,
    size: BigInt(size),
    mtimeNs: 3n,
    ctimeNs: 4n,
    isFile: () => true,
  });
  const handle = {
    async stat() {
      return stat(reads === 0 ? 8 : 9);
    },
    async read(buffer, offset, length, position) {
      requestedBytes += length;
      reads += 1;
      if (position < 8) {
        const bytesRead = Math.min(length, 8 - position);
        buffer.fill(0x68, offset, offset + bytesRead);
        return { bytesRead };
      }
      buffer[offset] = 0x67;
      return { bytesRead: 1 };
    },
  };

  await assert.rejects(
    referenceAssets.readBoundedHandle(handle, {
      path: "growing.png",
      role: "reference",
      expectedSize: 8,
      maxBytes: 8,
    }),
    { code: "REFERENCE_ASSET_CHANGED_DURING_READ" },
  );
  assert.equal(requestedBytes, 9);
  assert.equal(reads, 2);
});

test("zeroes an owned bounded capture when reading fails after allocation", async () => {
  const root = await mkdtemp(join(tmpdir(), "reference-capture-failure-"));
  const reference = join(root, "reference.png");
  let handle = null;
  let ownedBytes = null;
  try {
    await writeFile(reference, Buffer.alloc(128, 0x72));
    handle = await open(reference, "r");
    await assert.rejects(referenceAssets.readBoundedHandle(handle, {
      path: reference,
      role: "reference",
      captureBytes: true,
      onCapturedBytes: (bytes) => { ownedBytes = bytes; },
      afterReadChunk: () => { throw new Error("synthetic post-allocation failure"); },
    }), /synthetic post-allocation failure/);

    assert.ok(ownedBytes);
    assert.equal(ownedBytes.every((value) => value === 0), true);
  } finally {
    await handle?.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("one reference session keeps the original snapshot hash for every reuse comparison", async () => {
  assert.equal(typeof referenceAssets.createReferenceAssetSession, "function");
  const root = await mkdtemp(join(tmpdir(), "reference-session-"));
  const reference = join(root, "reference.png");
  const hero = join(root, "hero.png");
  const originalBytes = Buffer.from("original private reference bytes");
  let session = null;
  let capturedReferenceBytes = null;
  try {
    await writeFile(reference, originalBytes);
    session = await referenceAssets.createReferenceAssetSession({ referencePath: reference }, {
      onReferenceBytesCaptured: (bytes) => { capturedReferenceBytes = bytes; },
    });
    assert.notEqual(session.reference.path, reference);
    assert.equal(session.reference.sha256, sha256(originalBytes));
    assert.equal(Object.hasOwn(session.reference, "bytes"), false);
    const paletteBytes = session.takeReferenceBytes();
    assert.strictEqual(paletteBytes, capturedReferenceBytes);
    assert.deepEqual(paletteBytes, originalBytes);
    assert.equal(sha256(paletteBytes), session.reference.sha256);
    assert.throws(() => session.takeReferenceBytes(), {
      code: "REFERENCE_ASSET_BYTES_UNAVAILABLE",
    });
    assert.deepEqual(await readFile(session.reference.path), originalBytes);

    await writeFile(reference, "replacement reference bytes");
    await writeFile(hero, originalBytes);
    await assert.rejects(
      session.stageFinalAssets([{ role: "hero", path: hero }]),
      (error) => {
        assert.equal(error.code, "REFERENCE_ASSET_REUSE_FORBIDDEN");
        assert.equal(error.details.referenceSha256, session.reference.sha256);
        assert.equal(error.details.assetSha256, session.reference.sha256);
        return true;
      },
    );
  } finally {
    await session?.cleanup();
    await rm(root, { recursive: true, force: true });
  }
});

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
  let capturedReferenceBytes = null;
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
        onReferenceBytesCaptured: (bytes) => { capturedReferenceBytes = bytes; },
      }),
      { code: "REFERENCE_ASSET_STAGING_MISMATCH" },
    );
    assert.ok(capturedReferenceBytes);
    assert.equal(capturedReferenceBytes.every((value) => value === 0), true);
    await assert.rejects(access(stagingDirectory), { code: "ENOENT" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("cleanup automatically retries a transient removal failure before marking complete", async () => {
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

    await staged.cleanup();
    assert.equal(attempts, 2);
    await assert.rejects(access(staged.directory), { code: "ENOENT" });
  } finally {
    await rm(staged?.directory ?? join(root, "missing"), { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
});

test("cleanup reports its staging root after three failures and remains retryable", async () => {
  const root = await mkdtemp(join(tmpdir(), "reference-cleanup-persistent-"));
  const reference = join(root, "reference.png");
  let attempts = 0;
  let keepFailing = true;
  let session = null;
  try {
    await writeFile(reference, "private reference");
    session = await referenceAssets.createReferenceAssetSession({ referencePath: reference }, {
      removeDirectory: async (path, options) => {
        attempts += 1;
        if (keepFailing) {
          throw Object.assign(new Error("persistent remove failure"), { code: "EBUSY" });
        }
        return rm(path, options);
      },
    });

    await assert.rejects(
      session.cleanup(),
      (error) => {
        assert.equal(error.code, "REFERENCE_ASSET_CLEANUP_FAILED");
        assert.equal(error.details.stagingRoot, session.directory);
        assert.equal(error.details.attempts, 3);
        return true;
      },
    );
    assert.equal(attempts, 3);
    await access(session.directory);

    keepFailing = false;
    await session.cleanup();
    assert.equal(attempts, 4);
    await assert.rejects(access(session.directory), { code: "ENOENT" });
  } finally {
    keepFailing = false;
    await session?.cleanup().catch(() => {});
    await rm(root, { recursive: true, force: true });
  }
});
