# Night Janitor — an overnight repo crew

A small team of AI agents that works the night shift on a Node.js repository:
it checks for README/package.json script drift, stale dependencies, and aging
TODO/FIXME debt every 15 minutes, reviews its own findings, and leaves a
morning report a maintainer can act on.

Built with Tirion (Sonar's coding agent), run on Omega (Future AGI's agent
framework), quality-gated by SonarQube Cloud. Entry for the WeMakeDevs
Night Shift hackathon (17–23 Dec 2026).

## Run it

Requirements: Node.js 22.18+, a model provider (Gemini API key or local Ollama).

```bash
npm ci
node shift.mjs start first-pass ./sample-service
cat runs/first-pass.md
```

Overnight run (6 hours, one pass every 15 minutes):

```bash
bash overnight.sh ./sample-service
```

Pull-the-plug drill: start a pass with `PAUSE_FOR_DRILL=1`, kill the process
mid-run, then `node shift.mjs resume <run-id>` — completed steps are not
repeated; the run continues from its last checkpoint.
