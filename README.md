# Night Janitor — an overnight repo crew

A small team of AI agents that works the night shift on a Node.js repository:
it checks for README/package.json script drift, stale dependencies, and aging
TODO/FIXME debt every 15 minutes, reviews its own findings, and leaves a
morning report a maintainer can act on.

Built with Tirion (Sonar's coding agent), run on Omega (Future AGI's agent
framework), quality-gated by SonarQube Cloud. Entry for the WeMakeDevs
Night Shift hackathon (17–23 Dec 2026).

## What Night Janitor Does

Night Janitor runs three agents every 15 minutes (overnight loop) to inspect a
target Node.js repository:

1. **Inspector Agent** — Gathers deterministic evidence:
   - **Script names** referenced in README.md (`npm run X`) vs scripts defined in
     `package.json` — flags missing and undocumented scripts
   - **Dependencies** — Compares installed versions against npm registry latest,
     flags stale dependencies (version behind latest)
   - **TODO/FIXME/HACK comments** — Scans source files for TODO/FIXME/HACK
     comments, reports file:line and age in days from git blame
   
   **Inspector runs on Omega (Future AGI's agent framework) via AgentWorkflowRunner**.

2. **Reviewer Agent** — An LLM that checks the Inspector's explanations against
   the raw evidence lists and flags anything unsupported or overstated.
   Deterministic facts (missing script names, version numbers, file:line) must
   pass through unchanged; the Reviewer may only annotate, never rewrite facts.
   **Reviewer runs on Omega (Future AGI's agent framework) via AgentWorkflowRunner**.
3. **Reporter Agent** — Writes the morning report (Markdown):
   - Headline counts by severity (High = broken commands, Medium = stale deps,
     Low = TODO/FIXME/HACK debt)
   - Each finding with evidence link (file:line or version pair)
   - Repair suggestions in a separate section
   - "First seen / last seen" line per recurring finding using a small JSON
     state file so repeat findings can be tracked
   - **Reporter is a deterministic formatter (no LLM)**

## How to Run

### Requirements

- Node.js 22.18+
- A model provider (Gemini API key or local Ollama)
- Git (for git blame and state tracking)

### Install

```bash
npm ci
```

### Run One Pass

```bash
NIGHT_MODEL=ollama:qwen2.5:3b node shift.mjs start pass1 ./sample-service
cat runs/pass1.md
```

Replace `ollama:qwen2.5-coder:7b` with your preferred model (e.g., `gemini-flash` for
Google's Gemini API, or `ollama:llama3:8b` for a different local model).

**Default model**: When `NIGHT_MODEL` is unset, Night Janitor uses
`ollama:qwen2.5-coder:7b` (a 7B parameter local model that generates ~1.4 tok/s).

### Run Overnight Loop

The overnight loop runs one pass every 15 minutes for 6 hours (25 passes total,
spanning at least 6 hours). It writes a checkpoint after each pass so the run can
be resumed if interrupted:

```bash
bash overnight.sh ./sample-service
```

**Cadence**: Each pass starts exactly on its interval, with sleep time calculated
as `max(0, interval*60 - elapsed)`. The first pass starts immediately, and the
last pass ends after approximately 6 hours of total duration.

**Summary**: After each pass, a summary is written to `runs/shift-summary.md`. If
the summary already exists, it is rotated to `runs/shift-summary-<timestamp>.bak.md`
before creating a new one. The final summary includes all pass results and a list
of any failed passes.

### Pull-the-Plug Drill

The pull-the-plug drill lets you test Night Janitor's checkpointing and resume
capabilities:

1. Start a pass with `PAUSE_FOR_DRILL=1`:
   ```bash
   PAUSE_FOR_DRILL=1 NIGHT_MODEL=ollama:qwen2.5:3b node shift.mjs start drill1 ./sample-service
   ```

2. Wait for the "DRILL PAUSE" message (after evidence collection and LLM steps).

3. Kill the process:
   ```bash
   kill -9 <PID>
   ```

4. Resume from the checkpoint:
   ```bash
   node shift.mjs resume drill1
   ```

The resume step should skip the Inspector and Reviewer agents (already completed)
and only run the Reporter agent to write the final report.

### View Reports

All reports are written to `runs/` directory:

```bash
ls runs/
cat runs/pass1.md
cat runs/pass2.md
# ... etc.
```

## The 6-Hour Night Shift — 20–21 December 2026

On the night of 20–21 December 2026, Night Janitor ran a full unattended
shift on this repository's sample service: **26 passes over 6 hours 19
minutes** (20:19–02:39 WIB), one pass every 15 minutes, on a local model
(`qwen2.5-coder:7b` via Ollama) running on the same small machine — with
**zero failed passes**.

The machine restarted three times mid-shift, twice in the middle of a
pass. Each time, the crew resumed from its checkpoint: completed
Inspector/Reviewer work was not re-collected and no report was duplicated.

The final morning report found:

- **1 High** — `npm run demo`, a command the sample README promises but
  `package.json` does not define
- **1 Medium** — stale lodash (4.17.20 → 4.18.1)
- **3 Low** — aging TODO/FIXME comments with file and line

The full timestamped evidence lives in `runs/` (`pass-20261220-*.md` and
`shift-summary.md`). A 2-minute demo video — including a live
pull-the-plug drill (`runs/drill-video.md`) — is attached to the
hackathon submission.

## Project Quality Gate

Night Janitor is quality-gated by SonarQube Cloud. The project is tracked at:
https://sonarcloud.io/summary/overall?id=AlifRetro19_night-janitor&branch=main

### Quality Gate Requirements

- No unused variables
- No duplicated blocks
- All errors handled
- No console.log statements
- All tests passing (13/13 in `test/night-janitor.test.js`)

## Architecture

### Agent Workflow

```
Inspector Agent → Evidence Collection
                  ↓
Reviewer Agent → LLM Review of Evidence
                  ↓
Reporter Agent → Write Markdown Report
                  ↓
Checkpoint → Save to runs/<run-id>/state.json
```

### Evidence Collection

- **Scripts**: Diff between `README.md` scripts and `package.json` scripts
- **Dependencies**: Fetch `https://registry.npmjs.org/<name>/latest` (3 retries,
  10s timeout each) vs installed version from `package-lock.json`
- **TODO/FIXME/HACK**: Scan source files with regex, get age from `git blame`

### Omega Integration

Inspector and Reviewer run as Omega agent steps via `AgentWorkflowRunner` + `OmegaRuntime`, with `ChatCompletionsCompatibleProvider` pointing at Ollama (http://127.0.0.1:11434/v1), `timeoutMs: 900000`, trace at `runs/omega-trace.jsonl` (via `OMEGA_TRACE_FILE`). Reporter is a deterministic formatter (no LLM).

## Test Suite

Run the test suite:

```bash
npm test
```

Tests cover:
- Script diff detection
- Version comparison (major, minor, patch)
- TODO/FIXME/HACK comment scanning
- Multi-line comment handling
- Missing package-lock.json handling

## License

MIT — see [LICENSE](LICENSE).
