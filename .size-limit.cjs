/**
 *
 * Copyright 2020-2026 Splunk Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * https://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 */
module.exports = [
	{
		limit: '3 kB',
		name: 'artifacts/otel-api-globals.js',
		path: './packages/web/dist/artifacts/otel-api-globals.js',
	},

	{
		limit: '121 kB',
		name: 'artifacts/splunk-otel-web.js',
		path: './packages/web/dist/artifacts/splunk-otel-web.js',
	},
	{
		limit: '120 kB',
		name: 'web/cjs',
		path: './packages/web/dist/cjs/index.js',
	},

	{
		limit: '110 kB',
		name: 'artifacts/splunk-otel-web-session-recorder.js',
		path: './packages/session-recorder/dist/artifacts/splunk-otel-web-session-recorder.js',
	},

	{
		limit: '118 kB',
		name: 'session-recorder/cjs',
		path: './packages/session-recorder/dist/cjs/index.js',
	},

	{
		limit: '104 kB',
		name: 'session-recorder/esm',
		path: './packages/session-recorder/dist/esm/index.js',
	},
]
