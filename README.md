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

Everything runs locally. Your data stays on your machine. The only external calls are to whichever LLM API you configure.

---

## Quick Start

### Prerequisites

- **Node.js 20+** (check with `node -v`)
- **An API key** for at least one provider: [OpenAI](https://platform.openai.com/api-keys), [Anthropic](https://console.anthropic.com/), or a local [Ollama](https://ollama.ai/) instance

### Setup

```bash
# Clone the repo
git clone https://github.com/YOUR_USERNAME/AutoResearch-Dashboard.git
cd AutoResearch-Dashboard

# Install dependencies
npm install

# Set up your environment
cp .env.example .env
# Edit .env and add your API key(s)

# Initialize the database
npm run db:push

# Start the dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — you should see the experiments page.

---

## Your First Experiment (5 minutes)

An example dataset is included in `examples/geography-quiz/`. Here's how to use it:

### Step 1: Create an Experiment

Click **New Experiment**. Give it a name like "Geography Quiz — Baseline vs Enhanced".

### Step 2: Import the Dataset

Upload `examples/geography-quiz/dataset.csv`. The wizard auto-detects the `input`, `expected_output`, and `label` columns. You'll see 15 test cases.

### Step 3: Configure Scoring

Choose **Rubric** scoring mode and paste the contents of `examples/geography-quiz/rubric.txt` as your rubric prompt. Set the pass threshold to `0.75`.

The rubric judge is another LLM call that scores each response on a 0–1 scale. It's what makes this work for open-ended questions where exact string matching won't cut it.

### Step 4: Add Candidates

Create two candidates:

- **Baseline** — paste the contents of `examples/geography-quiz/baseline-prompt.txt` and check "Is Baseline"
- **Enhanced** — paste the contents of `examples/geography-quiz/enhanced-prompt.txt`

Notice the `{{input}}` template variable — it gets replaced with each test case's input at runtime.

### Step 5: Run It

Pick a model (GPT-4o-mini is cheapest for testing — the full 15-question run costs about $0.01), hit **Run**, and watch the results come in.

### Step 6: Read the Results

The results page shows a leaderboard: which candidate scored higher on average, how many passed your threshold, and the cost breakdown. Click into any test case to see the actual outputs side by side with a diff view.

---

## How Scoring Works

Three scoring modes:

**Exact Match** — normalized string comparison. Good for factual lookups with single correct answers.

**Rubric** — an LLM judge scores each response 0–1 using your custom rubric. You define what "good" means. The judge sees the input, reference answer, candidate output, and your rubric, then returns a score and reasoning.

**Composite** — weighted blend of exact match and rubric. Useful when you want partial credit: exact match for the core fact, rubric for explanation quality.

Pass/fail threshold is configurable (default 0.75). A "near miss" at 0.72 tells you something different than a hard fail at 0.15 — the results workbench lets you filter by score buckets to find patterns.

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
- **TypeScript 5.8**
- **Zod** for validation, **Papa Parse** for CSV handling

No Docker. No GPU. No cloud database. Just `npm install` and go.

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
