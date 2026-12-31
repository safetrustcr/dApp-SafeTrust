#!/usr/bin/env bash
# Fails when any named environment variable is empty, naming each one.
# GitHub passes a missing repository secret as an empty string, so without this
# the job only fails later, while waiting for an API that never started.
# Prints names only, never values.
#
#   bash scripts/check-required-env.sh NAME [NAME...]
set -euo pipefail

missing=()
for name in "$@"; do
  [[ -n "${!name:-}" ]] || missing+=("$name")
done

if (( ${#missing[@]} > 0 )); then
  message="Missing or empty: ${missing[*]}. Setup: docs/testnet-booking.md, \"GitHub secrets\"."
  if [[ -n "${GITHUB_ACTIONS:-}" ]]; then echo "::error::$message"; else echo "$message" >&2; fi
  exit 1
fi
echo "All $# required settings are set."
