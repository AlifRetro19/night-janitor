#!/bin/bash

set -euo pipefail

TARGET_DIR=${1:-./sample-service}
SHIFT_HOURS=${SHIFT_HOURS:-6}
SHIFT_INTERVAL_MIN=${SHIFT_INTERVAL_MIN:-15}
NIGHT_MODEL="${NIGHT_MODEL:-ollama:qwen2.5-coder:7b}"

START_TIME=$(date -Iseconds)
RUN_DIR="runs"
SUMMARY_FILE="$RUN_DIR/shift-summary.md"

echo "Starting overnight shift..."
echo "Target: $TARGET_DIR"
echo "Duration: $SHIFT_HOURS hours"
echo "Interval: every $SHIFT_INTERVAL_MIN minutes"
echo "Model: $NIGHT_MODEL"
echo "Start time: $START_TIME"
echo ""

mkdir -p "$RUN_DIR"

# Create summary file if it doesn't exist, or rotate if it exists
if [[ -f "$SUMMARY_FILE" ]]; then
  BACKUP_FILE="$RUN_DIR/shift-summary-$(date +%Y%m%d-%H%M%S).bak.md"
  echo "Rotating existing summary to $BACKUP_FILE"
  mv "$SUMMARY_FILE" "$BACKUP_FILE"
fi

if [[ ! -f "$SUMMARY_FILE" ]]; then
  echo "# Night Janitor Shift Summary" > "$SUMMARY_FILE"
  echo "" >> "$SUMMARY_FILE"
  echo "## Summary" >> "$SUMMARY_FILE"
  echo "- Start: $START_TIME" >> "$SUMMARY_FILE"
  echo "- Model: $NIGHT_MODEL" >> "$SUMMARY_FILE"
  echo "- End: (pending)" >> "$SUMMARY_FILE"
  echo "- Failed passes: (pending)" >> "$SUMMARY_FILE"
  echo "" >> "$SUMMARY_FILE"
fi

PASS_COUNT=0
FAILED_PASSES=()

# Calculate total intervals: SHIFT_HOURS * 60 / SHIFT_INTERVAL_MIN + 1
# This ensures first-start to last-end spans at least SHIFT_HOURS
TOTAL_INTERVALS=$((SHIFT_HOURS * 60 / SHIFT_INTERVAL_MIN + 1))

for ((i = 0; i < TOTAL_INTERVALS; i++)); do
  TIMESTAMP=$(date +%Y%m%d-%H%M)
  PASS_ID="pass-$TIMESTAMP"
  PASS_COUNT=$((PASS_COUNT + 1))

  echo "=========================================="
  echo "Pass $PASS_COUNT of $TOTAL_INTERVALS: $PASS_ID"
  PASS_START_ISO=$(date -Iseconds)
  PASS_START=$(date +%s)
  echo "Started at: $PASS_START_ISO"
  echo ""

  # Run the pass
  if NIGHT_MODEL="${NIGHT_MODEL:-}" node shift.mjs start "$PASS_ID" "$TARGET_DIR"; then
    echo "Pass $PASS_ID completed successfully"
    PASS_END=$(date +%s)
    PASS_END_ISO=$(date -Iseconds)
    echo "" >> "$SUMMARY_FILE"
    echo "## Pass $PASS_COUNT: $PASS_ID" >> "$SUMMARY_FILE"
    echo "- Start: $PASS_START_ISO" >> "$SUMMARY_FILE"
    echo "- End: $PASS_END_ISO" >> "$SUMMARY_FILE"
    echo "- Duration: $(($PASS_END - $PASS_START))s" >> "$SUMMARY_FILE"
    echo "- Status: ✓ Completed" >> "$SUMMARY_FILE"
    echo "- Report: \`runs/$PASS_ID.md\`" >> "$SUMMARY_FILE"
    echo "" >> "$SUMMARY_FILE"
  else
    EXIT_CODE=$?
    PASS_END=$(date +%s)
    PASS_END_ISO=$(date -Iseconds)
    echo "Pass $PASS_ID failed with exit code $EXIT_CODE"
    FAILED_PASSES+=("$PASS_ID")
    echo "" >> "$SUMMARY_FILE"
    echo "## Pass $PASS_COUNT: $PASS_ID" >> "$SUMMARY_FILE"
    echo "- Start: $PASS_START_ISO" >> "$SUMMARY_FILE"
    echo "- End: $PASS_END_ISO" >> "$SUMMARY_FILE"
    echo "- Duration: $(($PASS_END - $PASS_START))s" >> "$SUMMARY_FILE"
    echo "- Status: ✗ Failed (exit code: $EXIT_CODE)" >> "$SUMMARY_FILE"
    echo "- Report: \`runs/$PASS_ID.md\`" >> "$SUMMARY_FILE"
    echo "" >> "$SUMMARY_FILE"
    echo "Continuing to next pass..."
  fi

  echo ""

  # Wait for next interval (unless it's the last pass)
  if [[ $i -lt $((TOTAL_INTERVALS - 1)) ]]; then
    ELAPSED=$((PASS_END - PASS_START))
    WAIT_SEC=$((SHIFT_INTERVAL_MIN * 60 - ELAPSED))
    
    if [[ $WAIT_SEC -gt 0 ]]; then
      echo "Waiting ${WAIT_SEC}s until next pass..."
      sleep "$WAIT_SEC"
    else
      echo "Warning: Next pass started before interval completed (only ${ELAPSED}s elapsed)"
    fi
  fi
done

END_TIME=$(date -Iseconds)
echo ""
echo "=========================================="
echo "Shift completed at: $END_TIME"
echo "=========================================="
echo "Total passes: $PASS_COUNT"
echo "Successful passes: $((PASS_COUNT - ${#FAILED_PASSES[@]}))"
echo "Failed passes: ${#FAILED_PASSES[@]}"
echo ""

# Update summary
if [[ ${#FAILED_PASSES[@]} -gt 0 ]]; then
  echo "Failed passes: ${FAILED_PASSES[*]}" >> "$SUMMARY_FILE"
fi

echo "- End: $END_TIME" >> "$SUMMARY_FILE"
echo "" >> "$SUMMARY_FILE"
echo "## Final Summary" >> "$SUMMARY_FILE"
echo "- Total passes: $PASS_COUNT" >> "$SUMMARY_FILE"
echo "- Successful: $((PASS_COUNT - ${#FAILED_PASSES[@]}))" >> "$SUMMARY_FILE"
echo "- Failed: ${#FAILED_PASSES[@]}" >> "$SUMMARY_FILE"
echo "- Failed pass IDs: ${FAILED_PASSES[*]}" >> "$SUMMARY_FILE"
echo ""

echo "Shift summary written to $SUMMARY_FILE"
