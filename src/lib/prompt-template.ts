// Keep this list shared with the importer. Legacy rows can still have all
// their original columns in variablesJson, so enforce the boundary on render.
export const EXPECTED_KEYS = [
  "expected_output", "expectedOutput", "expected", "ground_truth",
  "groundTruth", "answer", "reference",
];
export const LABEL_KEYS = ["label", "name", "id", "title"];

const normalizeKey = (key: string) => key.toLowerCase().replace(/[^a-z0-9]/g, "");
const reserved = new Set(
  [...EXPECTED_KEYS, ...LABEL_KEYS, "references", "referenceJson", "split"].map(normalizeKey),
);

export function isEvaluationField(key: string) {
  return reserved.has(normalizeKey(key));
}

export function candidateVariables(variables: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(variables).filter(([key]) => !isEvaluationField(key)),
  );
}

const token = /{{\s*([a-zA-Z0-9_.-]+)\s*}}/g;

export function renderPromptTemplate(prompt: string, variables: Record<string, string>) {
  let templated = false;
  const rendered = prompt.replace(token, (_, key: string) => {
    templated = true;
    if (isEvaluationField(key)) {
      throw new Error(`{{${key}}} is reserved for evaluation. Use {{input}} or a custom input field.`);
    }
    if (!Object.hasOwn(variables, key)) {
      throw new Error(`Unknown prompt variable {{${key}}}. Check the dataset columns.`);
    }
    return variables[key];
  });

  if (templated) return rendered;
  if (!variables.input) return prompt.trim();
  return `${prompt.trim()}\n\nTest case input:\n${variables.input}`;
}

// Earlier versions appended an answer to plain prompts and allowed explicit
// references. Flag only potentially affected runs when reading old history.
export function legacyPromptAtRisk(prompt: string, hasAnswers: boolean) {
  const tokens = Array.from(prompt.matchAll(token));
  return tokens.length === 0 ? hasAnswers : tokens.some(([, key]) => isEvaluationField(key));
}
