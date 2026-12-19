# Night Janitor Project Summary

## Files Created

### Core Files
- **shift.mjs** - Main entry point with CLI (start/resume commands)
- **overnight.sh** - Overnight shift runner (loops passes every 15 minutes for 6 hours)
- **package.json** - Project configuration with scripts
- **.gitignore** - Ignores node_modules, runs/, state/, etc.
- **README.md** - Documentation

### Sample Service (sample-service/)
- **package.json** - Sample service with planted issues
- **README.md** - Documentation with planted issues
- **src/index.js** - HTTP server with TODO/FIXME comments
- **test/sample.test.js** - Passing test file

### Test Suite
- **test/night-janitor.test.js** - Test suite with 9 tests covering:
  - Script diff (missing/undocumented scripts)
  - Version comparison (stale dependencies)
  - TODO scan (TODO/FIXME/HACK comments)
- **test/fixtures/** - Test fixtures for all test cases

## Current Status

✅ **Tests**: All 13 tests passing
✅ **Sample Service**: Created with planted issues
✅ **Test Suite**: Complete and passing
✅ **overnight.sh**: Created and executable with 15-minute cadence
✅ **Checkpointing**: Implemented
✅ **Findings State**: Implemented
✅ **Omega Integration**: Inspector and Reviewer run on Omega via AgentWorkflowRunner
✅ **First-pass**: 7b model passed successfully
✅ **Drill**: Passed

## How to Run

### Run Tests
```bash
npm test
# or
node --test test/night-janitor.test.js
```

### Run One Pass
```bash
node shift.mjs start first-pass ./sample-service
```

### Run Drill (PAUSE_FOR_DRILL=1)
```bash
npm run drill
# or
PAUSE_FOR_DRILL=1 node shift.mjs start recovery-demo ./sample-service
```

### Run Overnight Shift
```bash
bash overnight.sh ./sample-service
```

### Run with Custom Model
```bash
NIGHT_MODEL=gemini:gemini-pro node shift.mjs start first-pass ./sample-service
```

## Project Structure
```
night-janitor/
├── shift.mjs                 # Main entry point
├── overnight.sh              # Overnight runner
├── package.json              # Project config
├── .gitignore                # Git ignore rules
├── README.md                 # Documentation
├── test/
│   ├── night-janitor.test.js # Test suite
│   └── fixtures/             # Test data
├── sample-service/
│   ├── package.json          # Sample service
│   ├── README.md             # Sample README
│   ├── src/
│   │   └── index.js          # Sample code
│   └── test/
│       └── sample.test.js    # Sample test
├── runs/                     # Output directory
└── state/                    # Findings state
```

## Output Files

Per run:
- `runs/<run-id>.md` - Morning report
- `runs/<run-id>.jsonl` - Event log
- `runs/<run-id>.checkpoint.json` - Checkpoint file

Across passes:
- `runs/shift-summary.md` - Summary of all passes
- `state/findings.json` - First/last seen per finding

## Next Steps to Complete

All major features implemented:
- Omega integration verified (Inspector/Reviewer use AgentWorkflowRunner)
- Git error handling in place
- Overnight loop with 15-minute cadence and summary rotation
- 13/13 tests passing
