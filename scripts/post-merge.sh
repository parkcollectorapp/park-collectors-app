#!/bin/bash
set -euo pipefail
CI=true pnpm install --frozen-lockfile
pnpm --filter @workspace/db run push
