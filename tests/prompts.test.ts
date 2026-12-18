import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { parseDatasetInput } from "../src/lib/datasets";
import { renderPromptTemplate } from "../src/lib/prompt-template";
import { computeCompositeScore, didPass } from "../src/lib/scoring";

test("plain instructions cannot copy the answer on any of the 15 geography rows", () => {
  const read = (file: string) => readFileSync("examples/geography-quiz/" + file, "utf8");
  const { parsedCases } = parseDatasetInput({ text: read("dataset.csv"), format: "csv" });
  assert.equal(parsedCases.length, 15);
  const baseline = read("baseline-prompt.txt");
  const enhanced = read("enhanced-prompt.txt");
  const plain = baseline.replace("{{input}}", "").trim();
  for (const { inputText, variables, expectedOutput } of parsedCases) {
    assert.deepEqual(variables, { input: inputText });
    assert.ok(expectedOutput);
    const legacy = { ...variables, expected_output: expectedOutput, expectedOutput };
    assert.equal(renderPromptTemplate(plain, legacy), plain + "\n\nTest case input:\n" + inputText);
    for (const prompt of [baseline, enhanced]) {
      assert.equal(renderPromptTemplate(prompt, legacy), prompt.replace("{{input}}", inputText));
    }
  }
});

test("CSV and JSON separate evaluation fields from custom input variables", () => {
  for (const key of ["expected_output", "expectedOutput", "expected", "ground_truth",
    "groundTruth", "answer", "reference", "ANSWER"]) {
    const record = { question: "Question", locale: "en", [key]: "Hidden", label: "Hint" };
    for (const format of ["json", "csv"] as const) {
      const text = format === "json" ? JSON.stringify([record])
        : Object.keys(record).join(",") + "\n" + Object.values(record).join(",");
      const [row] = parseDatasetInput({ text, format }).parsedCases;
      assert.equal(row.expectedOutput, "Hidden");
      assert.equal(row.label, "Hint");
      assert.equal(renderPromptTemplate("{{locale}} {{ input }}", row.variables), "en Question");
      assert.ok(!Object.values(row.variables).includes("Hidden"));
      assert.throws(() => renderPromptTemplate("{{" + key + "}}", record), /reserved/);
    }
  }
});

test("legacy labels, reference aliases and missing input fields are rejected", () => {
  for (const key of ["label", "name", "id", "title", "reference_json", "ground-truth", "split"]) {
    assert.throws(() => renderPromptTemplate("{{" + key + "}}", { [key]: "Hint" }), /reserved/);
  }
  assert.throws(() => renderPromptTemplate("{{imput}}", { input: "A" }), /Unknown/);
  assert.equal(renderPromptTemplate("{{input}}", { input: "{{answer}}" }), "{{answer}}");
});

test("zero is a valid score, missing required scores cannot pass at any threshold", () => {
  const composite = { mode: "COMPOSITE" as const, exactScore: 1, rubricScore: null,
    exactWeight: 1, rubricWeight: 0.5 };
  assert.equal(computeCompositeScore(composite), null);
  assert.equal(computeCompositeScore({ ...composite, rubricWeight: 0 }), 1);
  assert.equal(computeCompositeScore({ ...composite, rubricScore: 0.25 }), 0.75);
  assert.equal(didPass(null, 0), false);
  assert.equal(didPass(0, 0), true);
});
