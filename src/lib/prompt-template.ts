export function renderPromptTemplate(
  prompt: string,
  variables: Record<string, string>,
) {
  const templatePattern = /{{\s*([a-zA-Z0-9_.-]+)\s*}}/g;
  const hasTemplateTokens = templatePattern.test(prompt);

  templatePattern.lastIndex = 0;

  if (hasTemplateTokens) {
    return prompt.replace(templatePattern, (_, key: string) => variables[key] ?? "");
  }

  const fallbackSections = [
    prompt.trim(),
    variables.input
      ? `Test case input:\n${variables.input}`
      : undefined,
    variables.expected_output
      ? `Reference output:\n${variables.expected_output}`
      : variables.expectedOutput
        ? `Reference output:\n${variables.expectedOutput}`
        : undefined,
  ];

  return fallbackSections.filter(Boolean).join("\n\n");
}

