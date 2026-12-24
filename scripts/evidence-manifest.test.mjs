import test from "node:test";
import assert from "node:assert/strict";

import {
  assertManifestCommitFreshness,
  assertManifestShape,
  trackedFiles,
} from "./evidence-manifest.mjs";

const schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  type: "array",
  items: { type: "object" },
};

function evidence(id, type = "sanitized-artifact") {
  return {
    id,
    type,
    path: trackedFiles[0],
    sha256: "a".repeat(64),
    sanitized: true,
  };
}

function record(overrides = {}) {
  return {
    req_id: "TST-006",
    gate: "F1",
    test_cmd: "node scripts/evidence-manifest.mjs verify",
    env: {
      host: "local",
      arch: "x64",
      commit: "a".repeat(40),
      versions: { node: "v22" },
    },
    started_at: "2026-12-23T00:00:00.000Z",
    finished_at: "2026-12-23T00:00:01.000Z",
    status: "PARTIAL",
    evidence: [evidence("EVID-TST006-main")],
    limitations: "test",
    reviewer: {
      name: "Codex",
      provider: "OpenAI",
      is_author: true,
      review_artifact_id: null,
    },
    external_authorization: { required: false, ref: "not-required" },
    ...overrides,
  };
}

test("accepts the generated author-owned PARTIAL record", () => {
  assert.doesNotThrow(() => assertManifestShape([record()], schema));
});

test("rejects an independent reviewer without a linked review artifact", () => {
  assert.throws(
    () =>
      assertManifestShape(
        [
          record({
            reviewer: {
              name: "Reviewer",
              provider: "external",
              is_author: false,
              review_artifact_id: null,
            },
          }),
        ],
        schema,
      ),
    /REVIEWER_REQUIRES_INDEPENDENT_ARTIFACT/,
  );
});

test("accepts an independent reviewer only when linked to independent-review evidence", () => {
  const review = evidence("EVID-TST006-review", "independent-review");
  assert.doesNotThrow(() =>
    assertManifestShape(
      [
        record({
          status: "PASS",
          evidence: [evidence("EVID-TST006-main"), review],
          reviewer: {
            name: "Reviewer",
            provider: "external",
            is_author: false,
            review_artifact_id: review.id,
          },
        }),
      ],
      schema,
    ),
  );
});

test("rejects duplicate evidence IDs and duplicate records", () => {
  assert.throws(
    () =>
      assertManifestShape(
        [
          record({
            evidence: [
              evidence("EVID-TST006-duplicate"),
              evidence("EVID-TST006-duplicate"),
            ],
          }),
        ],
        schema,
      ),
    /DUPLICATE_ID/,
  );

  assert.throws(
    () => assertManifestShape([record(), record()], schema),
    /DUPLICATE_RECORD/,
  );
});

test("reports malformed environment structure as a contract error", () => {
  const invalid = record();
  invalid.env = {};
  assert.throws(
    () => assertManifestShape([invalid], schema),
    /INVALID_EVIDENCE_MANIFEST:ENV/,
  );
});

test("accepts a manifest generated at HEAD or immediately before the commit", () => {
  const head = "b".repeat(40);
  const parent = "a".repeat(40);
  assert.doesNotThrow(() =>
    assertManifestCommitFreshness(record(), head, parent),
  );
});

test("rejects a stale manifest commit", () => {
  assert.throws(
    () =>
      assertManifestCommitFreshness(record(), "b".repeat(40), "c".repeat(40)),
    /EVIDENCE_MANIFEST_STALE_COMMIT/,
  );
});
