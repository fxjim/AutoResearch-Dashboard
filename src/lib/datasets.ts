import Papa from "papaparse";
import { ScoreMode } from "@prisma/client";

import type { ParsedDatasetCase, ScoreSnapshot } from "@/lib/types";

const INPUT_KEYS = ["input", "prompt", "question", "case", "text", "query"];
const EXPECTED_KEYS = [
  "expected_output",
  "expectedOutput",
  "expected",
  "ground_truth",
  "groundTruth",
  "answer",
  "reference",
];
const LABEL_KEYS = ["label", "name", "id", "title"];
const EXPECTED_KEYS_LOWER = EXPECTED_KEYS.map((key) => key.toLowerCase());
const LABEL_KEYS_LOWER = LABEL_KEYS.map((key) => key.toLowerCase());

function stringifyValue(value: unknown) {
  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  return JSON.stringify(value, null, 2);
}

function createLookupMap(record: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [key.toLowerCase(), value]),
  );
}

function getFirstValue(
  record: Record<string, string>,
  keys: string[],
  lookup = createLookupMap(record),
) {
  for (const key of keys) {
    const value = lookup[key.toLowerCase()];
    if (value && value.trim()) {
      return value.trim();
    }
  }

  return undefined;
}

function normalizeRecord(input: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(input).map(([key, value]) => [key.trim(), stringifyValue(value)]),
  );
}

function mapRecordToCase(record: Record<string, unknown>, index: number): ParsedDatasetCase {
  const normalized = normalizeRecord(record);
  const lookup = createLookupMap(normalized);
  const explicitInput = getFirstValue(normalized, INPUT_KEYS, lookup);
  const nonReservedEntries = Object.entries(normalized).filter(([key, value]) => {
    if (!value.trim()) {
      return false;
    }

    const lowered = key.toLowerCase();

    return (
      !LABEL_KEYS_LOWER.includes(lowered) && !EXPECTED_KEYS_LOWER.includes(lowered)
    );
  });
  const inputText =
    explicitInput ??
    (nonReservedEntries.length === 1 ? nonReservedEntries[0]?.[1].trim() : undefined);

  if (!inputText) {
    throw new Error(
      `Dataset row ${index + 1} is missing an explicit input column. Use one of these columns: ${INPUT_KEYS.join(", ")}.`,
    );
  }

  const expectedOutput = getFirstValue(normalized, EXPECTED_KEYS, lookup);
  const label = getFirstValue(normalized, LABEL_KEYS, lookup) ?? `Case ${index + 1}`;
  const variables = {
    ...normalized,
    input: normalized.input ?? inputText.trim(),
    expected_output:
      normalized.expected_output ?? normalized.expectedOutput ?? expectedOutput ?? "",
    expectedOutput:
      normalized.expectedOutput ?? normalized.expected_output ?? expectedOutput ?? "",
    label: normalized.label ?? label,
  };

  return {
    label,
    inputText: inputText.trim(),
    expectedOutput,
    variables,
  };
}

function parseJsonDataset(text: string): ParsedDatasetCase[] {
  const parsed = JSON.parse(text) as unknown;
  const rows = Array.isArray(parsed)
    ? parsed
    : typeof parsed === "object" &&
        parsed !== null &&
        "cases" in parsed &&
        Array.isArray(parsed.cases)
      ? parsed.cases
      : null;

  if (!rows) {
    throw new Error("JSON datasets must be an array, or an object with a `cases` array.");
  }

  return rows.map((row, index) => {
    if (typeof row === "string") {
      return {
        label: `Case ${index + 1}`,
        inputText: row,
        variables: {
          input: row,
        },
      } satisfies ParsedDatasetCase;
    }

    if (typeof row !== "object" || row === null) {
      throw new Error(`JSON row ${index + 1} must be a string or object.`);
    }

    return mapRecordToCase(row as Record<string, unknown>, index);
  });
}

function parseCsvDataset(text: string): ParsedDatasetCase[] {
  const result = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header) => header.trim(),
  });

  if (result.errors.length > 0) {
    throw new Error(result.errors[0]?.message ?? "CSV parsing failed.");
  }

  if (!result.data.length) {
    throw new Error("CSV datasets must include at least one row.");
  }

  return result.data.map((row, index) => mapRecordToCase(row, index));
}

function inferDatasetFormat(text: string) {
  const firstNonWhitespaceCharacter = text.trim().charAt(0);

  if (firstNonWhitespaceCharacter === "[" || firstNonWhitespaceCharacter === "{") {
    return "json" as const;
  }

  return "csv" as const;
}

export function parseDatasetInput({
  text,
  format,
}: {
  text: string;
  format: "json" | "csv";
}): { parsedCases: ParsedDatasetCase[]; resolvedFormat: "json" | "csv" } {
  const normalizedText = text.trim();

  if (!normalizedText) {
    throw new Error("Add dataset content by pasting text or uploading a file.");
  }

  const orderedFormats = Array.from(
    new Set<"json" | "csv">([
      format,
      inferDatasetFormat(normalizedText),
      format === "json" ? "csv" : "json",
    ]),
  );

  let lastError: Error | null = null;

  for (const candidateFormat of orderedFormats) {
    try {
      const parsedCases =
        candidateFormat === "json"
          ? parseJsonDataset(normalizedText)
          : parseCsvDataset(normalizedText);

      if (!parsedCases.length) {
        continue;
      }

      return {
        parsedCases,
        resolvedFormat: candidateFormat,
      };
    } catch (error) {
      lastError =
        error instanceof Error
          ? error
          : new Error("Dataset import completed, but no test cases were found.");
    }
  }

  throw lastError ?? new Error("Dataset import completed, but no test cases were found.");
}

export function validateDatasetForScoreMode(
  parsedCases: ParsedDatasetCase[],
  scoreConfig: Pick<ScoreSnapshot, "mode" | "exactWeight" | "rubricWeight">,
) {
  const exactRequired =
    scoreConfig.mode === ScoreMode.EXACT_MATCH ||
    (scoreConfig.mode === ScoreMode.COMPOSITE &&
      (scoreConfig.exactWeight ?? 0) > 0);

  if (!exactRequired) {
    return;
  }

  const missingExpected = parsedCases.findIndex(
    (testCase) => !testCase.expectedOutput?.trim(),
  );

  if (missingExpected !== -1) {
    throw new Error(
      `Test case ${missingExpected + 1} is missing an expected output, which is required for exact-match scoring.`,
    );
  }
}
