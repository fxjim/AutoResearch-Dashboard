import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("fresh SQLite setup, provider failures and winner selection", async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), "dashboard-tests-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  process.env.DATABASE_URL = "file:" + join(tmp, "new", "test.db");
  process.env.DASHBOARD_FIXTURE = "offline";
  const setup = () => execFileSync(process.execPath, ["scripts/prepare-database.mjs"]);
  setup();
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "db", "push", "--skip-generate"]);

  const { db } = await import("../src/lib/db");
  t.after(() => db.$disconnect());
  const { executeExperimentRun } = await import("../src/lib/runs");
  const { getRunDetail, buildLeaderboard } = await import("../src/lib/queries");
  const { promoteWinner, promotionBlock } = await import("../src/lib/promotion");
  const exp = await db.experiment.create({
    data: {
      name: "Quiz",
      providerConfig: { create: {
        name: "Local fixture", model: "test", baseUrl: "https://fixture.invalid/v1",
        apiKeyEnvVar: "DASHBOARD_FIXTURE",
      } },
      scoreConfig: { create: { mode: "EXACT_MATCH", passThreshold: 0 } },
      candidates: { create: [
        { name: "Baseline", promptText: "Answer {{input}}", isBaseline: true },
        { name: "Variant", promptText: "Answer briefly" },
      ] },
      dataset: { create: {
        name: "Cases", format: "CSV", sourceText: "", rowCount: 2,
        testCases: { create: ["A", "B"].map((inputText, position) => ({
          inputText, position, expectedOutput: "Secret",
          variablesJson: JSON.stringify({ input: inputText, expected_output: "Secret", label: "Hidden" }),
        })) },
      } },
    },
  });
  setup(); // A second initialization must preserve prior data.
  // Advance the test clock past the Anthropic delay between simulated calls.
  let now = Date.now();
  t.mock.method(Date, "now", () => (now += 3000));
  const calls: string[] = [];
  let reply: (prompt: string) => string | null = () => "Wrong";
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const prompt = JSON.parse(String(init.body)).messages[0].content;
    calls.push(prompt);
    const text = reply(prompt);
    if (text === null) return Response.json({ error: { message: "Offline" } }, { status: 503 });
    return url.endsWith("/messages")
      ? Response.json({ content: [{ type: "text", text }] })
      : Response.json({ choices: [{ message: { content: text } }] });
  });
  async function run() {
    calls.length = 0;
    const data = await getRunDetail(await executeExperimentRun(exp.id));
    assert.ok(data);
    return data;
  }

  const clean = await run();
  assert.equal(clean.status, "COMPLETED");
  assert.equal(calls.length, 4);
  assert.ok(calls.every((prompt) => !/Secret|Hidden/.test(prompt)));
  assert.ok(clean.results.every((r) => r.compositeScore === 0 && r.passed));
  const [first, second] = clean.experiment.candidates;
  const promote = (id: string) => promoteWinner(exp.id, id, second.id);
  assert.equal(await promoteWinner(exp.id, clean.id, first.id), true);
  assert.equal(await promoteWinner("other", clean.id, second.id), false);
  assert.equal(await promoteWinner(exp.id, clean.id, "other"), false);
  assert.equal(await promote(""), false);

  const old = await db.run.update({
    where: { id: clean.id }, data: { scoreSnapshotJson: "{}" },
  });
  assert.equal(await promote(old.id), false);

  reply = () => null;
  const outage = await run();
  assert.equal(outage.status, "COMPLETED_WITH_ERRORS");
  assert.ok(outage.results.every((r) => !r.passed && r.errorText && r.compositeScore === null));
  assert.equal(await promote(outage.id), false);
  const board = buildLeaderboard(outage.experiment.candidates, outage.results);
  assert.ok(board.every((row) => row.completedCases === 0 && row.errorCount === 2 &&
    row.passRate === null && row.averageScore === null));

  reply = (prompt) => prompt.endsWith("B") ? null : "Secret";
  const partial = await run();
  const partialBoard = buildLeaderboard(partial.experiment.candidates, partial.results);
  assert.ok(partialBoard.every((row) => row.completedCases === 1 &&
    row.errorCount === 1 && row.averageScore === 1 && row.passRate === 1));
  assert.equal(await promote(partial.id), false);

  reply = () => " ";
  const empty = await run();
  assert.equal(await promote(empty.id), false);
  assert.ok(empty.results.every((r) => !r.passed && r.compositeScore === null));

  await db.scoreConfig.update({ where: { experimentId: exp.id }, data: {
    mode: "COMPOSITE", rubricPrompt: "Grade", exactWeight: 1, rubricWeight: 1,
  } });
  for (const baseUrl of ["https://fixture.invalid/v1", "https://api.anthropic.com/v1"]) {
    await db.providerConfig.update({ where: { id: exp.providerConfigId }, data: { baseUrl } });
    for (const bad of ["garbage", '{"score":2}', null]) {
      reply = (prompt) => prompt.includes("Reference output:") ? bad : "Secret";
      const failedJudge = await run();
      assert.equal(calls.length, 8);
      assert.ok(failedJudge.results.every((r) => r.exactMatchScore === 1 &&
        r.compositeScore === null && !r.passed && r.errorText));
      assert.equal(await promote(failedJudge.id), false);
    }
    reply = (prompt) => prompt.includes("Reference output:") ? '{"score":0.5}' : "Secret";
    const valid = await run();
    assert.ok(valid.results.every((r) => r.compositeScore === 0.75));
    assert.equal(promotionBlock(valid), null);
    assert.ok(promotionBlock({ ...valid, status: "RUNNING" }));
    assert.ok(promotionBlock({ ...valid, results: valid.results.slice(1) }));
    await db.runResult.delete({ where: { id: valid.results[0].id } });
    assert.equal(await promote(valid.id), false);
  }
  assert.equal((await db.experiment.findUniqueOrThrow({ where: { id: exp.id } })).winnerCandidateId, first.id);
  await db.candidate.update({ where: { id: second.id }, data: { promptText: "Leak {{answer}}" } });
  await assert.rejects(run(), /reserved/);
  assert.equal(calls.length, 0);
});
