#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../../.." && pwd)"
CHECK_DIR="$(mktemp -d)"
trap 'rm -rf "${CHECK_DIR}"' EXIT

mkdir -p "${CHECK_DIR}/output"
SEMCONV_OUTPUT_DIR="${CHECK_DIR}/output" "${SCRIPT_DIR}/generate.sh"
diff -ru "${ROOT_DIR}/packages/otel-client-side-semantic-conventions/src" "${CHECK_DIR}/output/src"

GENERATED_DIR="${ROOT_DIR}/packages/otel-client-side-semantic-conventions/src"
DECLARATION_DIR="${CHECK_DIR}/declarations"
mkdir -p "${DECLARATION_DIR}"
pnpm --dir "${ROOT_DIR}" exec tsc \
	--declaration \
	--emitDeclarationOnly \
	--strict \
	--target ES2022 \
	--module ESNext \
	--moduleResolution bundler \
	--declarationDir "${DECLARATION_DIR}" \
	"${GENERATED_DIR}/attribute-keys.ts"
EXPECTED_DECLARATION="${CHECK_DIR}/expected-attribute-keys.d.ts"
tail -n +3 "${GENERATED_DIR}/attribute-keys.d.ts" > "${EXPECTED_DECLARATION}"
diff -u "${EXPECTED_DECLARATION}" "${DECLARATION_DIR}/attribute-keys.d.ts"
