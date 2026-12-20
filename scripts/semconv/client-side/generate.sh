#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../../.." && pwd)"
source "${SCRIPT_DIR}/versions.env"
source "${ROOT_DIR}/scripts/semconv/weaver.env"
OUTPUT_DIR="${SEMCONV_OUTPUT_DIR:-${ROOT_DIR}/packages/otel-client-side-semantic-conventions}"

TEMP_DIR="$(mktemp -d)"
WEAVER_HOME="$(mktemp -d)"
trap 'rm -rf "${TEMP_DIR}" "${WEAVER_HOME}"' EXIT

git -C "${TEMP_DIR}" init
git -C "${TEMP_DIR}" remote add origin "${CLIENT_SIDE_SEMCONV_REPOSITORY}"
git -C "${TEMP_DIR}" fetch --depth=1 origin "${CLIENT_SIDE_SEMCONV_COMMIT}"
git -C "${TEMP_DIR}" checkout --detach FETCH_HEAD

docker run --rm \
	-u "$(id -u):$(id -g)" \
	-e HOME=/weaver-home \
	-v "${WEAVER_HOME}:/weaver-home" \
	-v "${TEMP_DIR}/model:/source" \
	-v "${SCRIPT_DIR}/templates:/weaver/templates" \
	-v "${OUTPUT_DIR}:/output" \
	-w /output \
	otel/weaver:v${WEAVER_VERSION}@${WEAVER_IMAGE_DIGEST} \
	registry generate \
	--registry=/source \
	--v2 \
	--templates=/weaver/templates \
	constants \
	/output
