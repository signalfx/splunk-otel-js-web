#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../../.." && pwd)"
CHECK_DIR="$(mktemp -d)"
trap 'rm -rf "${CHECK_DIR}"' EXIT

mkdir -p "${CHECK_DIR}/output"
SEMCONV_OUTPUT_DIR="${CHECK_DIR}/output" "${SCRIPT_DIR}/generate.sh"
diff -ru "${ROOT_DIR}/packages/otel-client-side-semantic-conventions/src" "${CHECK_DIR}/output/src"
