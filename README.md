# AutoResearch Dashboard

A local-first web UI for running prompt experiments on your Mac — no GPU required.

Built on [Andrej Karpathy's AutoResearch](https://github.com/karpathy/autoresearch) concept: systematically test prompt variants against datasets, score them with an LLM judge, and promote the winner. This project adds a full visual dashboard so you can do it all from your browser instead of the command line.

![Next.js](https://img.shields.io/badge/Next.js_15-black?logo=next.js) ![SQLite](https://img.shields.io/badge/SQLite-blue?logo=sqlite) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)

---

## What It Does

You have a prompt powering an AI feature. You think you can make it better. But how do you *know* it's better — not just on one example, but across 50 or 100?

AutoResearch Dashboard lets you:

1. **Import a test dataset** (CSV or JSON) — your questions, expected answers, and labels
2. **Write prompt candidates** — a baseline and one or more variants with `{{variable}}` templates
3. **Pick a model** — GPT-4o-mini, Claude Haiku, Claude Sonnet, or any OpenAI-compatible endpoint (including local Ollama)
4. **Run the experiment** — every candidate × every test case, scored automatically
5. **Compare results** — leaderboard with avg score, pass rate, cost, and per-question diffs

The dashboard stores experiments and results in local SQLite. The configured provider receives each rendered candidate prompt. Rubric grading also sends the input, expected answer, candidate output and rubric to the judge. Use a local endpoint if the data needs to stay on your machine.

---

## Quick Start

Use Node.js 22 and npm. The test suite uses simulated responses and a temporary database. You can verify the installation without a model account.

### First install

```bash
git clone https://github.com/fxjim/AutoResearch-Dashboard.git
cd AutoResearch-Dashboard
npm ci
cp .env.example .env
npm run db:push
npm test
npm run dev
```

Open [the local dashboard](http://localhost:3000). For real runs, put the provider key in your local `.env` and restart the server. In the form enter the variable name, such as `OPENAI_API_KEY`. With Ollama, use the `OLLAMA_API_KEY` placeholder from the supplied example.

### Upgrading from 1.0.0

Stop the local server, back up your database and keep your current `.env`. After updating the checkout, run `npm ci` and `npm run db:push` before starting the server. The schema now allows unscored results. Existing experiments, results and saved selections remain in place. Review older selections before relying on them. Runs that could have sent a reference to a candidate need a clean rerun before a new promotion.

### First experiment

1. Choose **New Experiment**. Name the experiment and paste [the baseline prompt](examples/geography-quiz/baseline-prompt.txt) into the baseline field.
2. Choose CSV and upload [the geography dataset](examples/geography-quiz/dataset.csv). It has 15 questions.
3. Choose a provider and model. For a first run, select **Exact match** and leave the pass threshold at 1. For open-ended grading, select **Rubric** and paste [the judge instructions](examples/geography-quiz/rubric.txt).
4. Paste [the enhanced prompt](examples/geography-quiz/enhanced-prompt.txt) into the variant field. The form includes the baseline automatically.
5. Choose **Create Experiment**, then **Run Experiment**. Two prompts across 15 questions require 30 generations. Rubric scoring adds up to 30 judge calls. Remote providers may charge for these requests.
6. Compare the results and inspect individual cases before promoting a winner.

### Prompt inputs

Use `{{input}}` for the question and named placeholders for custom input columns. If you omit placeholders, the runner appends just the test input. Keep answers in `expected_output` and labels in `label`. The runner rejects unknown fields and reserved aliases, including `answer`, `reference`, `ground_truth`, `name`, `id` and `title`, before generation. Check that your own input columns and prompt text do not contain the answer key.

## How Scoring Works

Three scoring modes:

**Exact Match** — normalized string comparison. Good for factual lookups with single correct answers.

**Rubric** — an LLM judge scores each response 0–1 using your custom rubric. You define what "good" means. The judge sees the input, reference answer, candidate output, and your rubric, then returns a score and reasoning.

**Composite** — weighted blend of exact match and rubric. Useful when you want partial credit: exact match for the core fact, rubric for explanation quality.

A valid score passes when it meets or exceeds the configured threshold. An empty response, a provider error or an invalid required grade leaves the case **unscored**, even at a threshold of zero. Averages and pass rates use scored cases only. A run needs valid scores for every candidate on every test case before promotion.

---

## Supported Providers

| Provider | Models | Config |
|----------|--------|--------|
| **OpenAI** | gpt-4o-mini, gpt-4o, gpt-4.1 | Set `OPENAI_API_KEY` in `.env` |
| **Anthropic** | claude-haiku-4-5, claude-sonnet-4, claude-opus-4 | Set `ANTHROPIC_API_KEY` in `.env` |
| **Ollama** (local) | Any model you've pulled | Set base URL to `http://localhost:11434/v1` |
| **Any OpenAI-compatible API** | Varies | Set custom base URL + API key env var |

Provider configs are created in the experiment wizard. You can set up as many as you want and reuse them across experiments.

---

## Project Structure

```
├── src/
│   ├── app/                    # Next.js App Router pages
│   │   ├── experiments/        # List, create, detail views
│   │   ├── runs/               # Results & leaderboard
│   │   └── actions/            # Server actions (experiment CRUD, run execution)
│   ├── components/
│   │   ├── experiments/        # Wizard, run form
│   │   ├── results/            # Leaderboard, workbench, diffs
│   │   ├── layout/             # App shell, sidebar
│   │   └── ui/                 # Base components (button, input, etc.)
│   └── lib/
│       ├── providers/          # OpenAI + Anthropic API integrations
│       ├── runs.ts             # Experiment execution engine
│       ├── scoring.ts          # Exact match, rubric, composite scoring
│       ├── datasets.ts         # CSV/JSON import parsing
│       └── prompt-template.ts  # {{variable}} template rendering
├── prisma/
│   └── schema.prisma           # Database schema (SQLite)
├── examples/
│   └── geography-quiz/         # Sample dataset, prompts, and rubric
├── data/                       # SQLite database (created on first run)
└── public/                     # Static assets
```

---

## Tech Stack

- **Next.js 15** (App Router, Server Actions)
- **React 19**
- **Prisma 6** + **SQLite** (zero-config local database)
- **Tailwind CSS 4**
- **TypeScript 5**
- **Zod** for validation, **Papa Parse** for CSV handling

Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` to verify a change locally.

---

## Tips From Our Experience

We built this to optimize a chatbot that answers domain-specific questions. A few things we learned:

**Start with a bad model on purpose.** We ran our first experiments on GPT-4o-mini ($0.03 total for 224 test cases × 2 candidates). It scored terribly, but it told us *where* the prompt was failing. Cheap signal.

**Your rubric is a prompt too.** The LLM judge is only as good as your rubric. If results look wrong, the rubric is usually the problem — not the candidate. Iterate on it.

**Watch the near-misses.** In our tests, we had 22 results scoring 0.72 against a 0.75 pass threshold. All were failing on the same rubric criterion. Fixing that one criterion (by upgrading the model) would have flipped our pass rate from 33% to 53% overnight.

**Data beats instructions.** Our "full rules" prompt improved accuracy 17% over baseline. But adding actual reference data to the prompt improved it 131%. Prompt engineering matters, but if the model doesn't have the facts, no amount of instruction helps.

**Test across models before committing.** We ran the same experiment on GPT-4o-mini, Claude Haiku, and Claude Sonnet. Same dataset, same rubric. The ranking of candidates changed between models. Your "best prompt" might only be best on one model.

---

## Limitations

- **Single-turn only** — each test case is one prompt → one response. No multi-turn conversations yet.
- **No streaming** — results are computed server-side and displayed when complete. Long runs show a loading state.
- **SQLite** — great for local use, but won't scale to team collaboration. Swap to Postgres via Prisma if needed.
- **No auth** — it's a local tool. Don't expose it to the internet without adding authentication.

---

## Contributing

PRs welcome. Some things that would be useful:

- Multi-turn conversation support
- Real-time streaming results
- Export results to CSV/JSON
- Side-by-side visual diff improvements
- More provider integrations (Google Gemini, Mistral, etc.)

---

## Credits

Inspired by [Andrej Karpathy's AutoResearch](https://github.com/karpathy/autoresearch) — the idea that prompt engineering should be treated like research: form a hypothesis, run an experiment, measure the result.

---

## License

MIT
