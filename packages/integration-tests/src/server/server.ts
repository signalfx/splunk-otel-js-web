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
import * as fs from 'node:fs'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'

import cors from '@fastify/cors'
import fastifyStatic from '@fastify/static'
import fastifyView from '@fastify/view'
import fastifyWebsockets from '@fastify/websocket'
import ejs from 'ejs'
import Fastify from 'fastify'

import { delayMiddleware, noCacheMiddleware, serverTimingMiddleware } from './middlewares'
import { RENDER_AGENT_TEMPLATE } from './render-agent'

const GLOBAL_TEST_BUFFER_TIMEOUT = 20

const fastify = Fastify({
	logger: {
		transport: {
			options: {
				colorize: true,
				ignore: 'pid,hostname',
				translateTime: 'SYS:standard',
			},
			target: 'pino-pretty',
		},
	},
})

fastify.register(cors)
fastify.register(fastifyView, {
	engine: {
		ejs: ejs,
	},
	root: path.join(__dirname, '../tests'),
})
fastify.register(fastifyStatic, {
	list: true,
	prefix: '/public/',
	root: path.join(__dirname, '../tests'),
})

fastify.register(fastifyStatic, {
	decorateReply: false,
	prefix: '/artifacts/',
	root: path.join(__dirname, '../../../web/dist/artifacts'),
})

fastify.register(fastifyStatic, {
	decorateReply: false,
	prefix: '/session-recorder-artifacts/',
	root: path.join(__dirname, '../../../session-recorder/dist/artifacts'),
})

fastify.register(fastifyStatic, {
	decorateReply: false,
	prefix: '/build-plugins-test-project-artifacts/',
	root: path.join(__dirname, '../../../build-plugins/tests/project/dist/'),
})

fastify.addHook('preHandler', delayMiddleware)
fastify.addHook('onSend', serverTimingMiddleware)
fastify.addHook('onSend', noCacheMiddleware)

fastify.register(fastifyWebsockets)
fastify.register(function (f) {
	f.get('/ws', { websocket: true }, (socket) => {
		socket.on('message', () => {
			socket.send('hi from server')
		})
	})
})

fastify.post('/api/v2/spans', (request, reply) => {
	reply.send('')
})

void fastify.register((replayServer, _options, done) => {
	replayServer.removeContentTypeParser('application/json')
	replayServer.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_request, body, done) =>
		done(null, body),
	)
	replayServer.post<{ Body: Buffer }>('/api/v1/rumreplay', (request) => {
		const body = gunzipSync(request.body, { maxOutputLength: 2 * 1024 * 1024 }).toString()
		const { resourceLogs } = JSON.parse(body) as {
			resourceLogs: Array<{ resource: { attributes: Array<{ key: string; value: { stringValue?: string } }> } }>
		}
		const sessionId = resourceLogs[0]?.resource.attributes.find(({ key }) => key === 'splunk.rumSessionId')?.value
			.stringValue
		return { sessionId }
	})
	done()
})

fastify.post('/echo', (request, reply) => {
	const { body } = request
	const text = typeof body === 'string' ? body : JSON.stringify(body)

	reply
		.type('application/json')
		.header('X-Content-Type-Options', 'nosniff')
		.send({ body: text ?? '' })
})

fastify.get('/some-data', (request, reply) => {
	reply.send({
		key1: 'value1',
		key2: 'value2',
		key3: 'value3',
	})
})

fastify.get('/fetch/delayed-body', async (_request, reply) => {
	reply.hijack()
	reply.raw.writeHead(200, {
		'cache-control': 'no-store',
		'content-type': 'text/plain',
	})
	reply.raw.write('first-')
	await new Promise((resolve) => setTimeout(resolve, 100))
	reply.raw.end('last')
})

fastify.get<{
	Querystring: {
		noCache?: string
		tao?: string
	}
}>('/timing-resource', (request, reply) => {
	if (request.query.tao === 'on') {
		reply.header('Timing-Allow-Origin', '*')
	}

	reply.send({ resource: 'timing-test' })
})

// Endpoint that echoes the traceparent header for testing trace propagation
fastify.get('/echo-traceparent', (request, reply) => {
	reply
		.type('application/json')
		.header('X-Content-Type-Options', 'nosniff')
		.send({ traceparent: request.headers.traceparent ?? null })
})

fastify.get('/no-server-timings', (request, reply) => {
	reply.removeHeader('Server-Timing')
	reply.send()
})

fastify.get('/', (request, reply) => {
	reply.send()
})

fastify.get('/docload/docload-streamed-navigation.ejs', async (request, reply) => {
	const beaconUrl = new URL(`http://${request.headers.host}/api/v2/spans`)
	const agent = ejs.render(RENDER_AGENT_TEMPLATE, {
		customOptions: '{}',
		file: '/artifacts/splunk-otel-web.js',
		noInit: false,
		options: JSON.stringify({
			applicationName: 'splunk-otel-js-dummy-app',
			beaconEndpoint: beaconUrl.toString(),
			bufferTimeout: GLOBAL_TEST_BUFFER_TIMEOUT,
			debug: true,
			experimental: true,
			exporter: { otlp: true },
		}),
		otelApiGlobalsFile: '/artifacts/otel-api-globals.js',
	})

	reply.hijack()
	reply.raw.writeHead(200, {
		'cache-control': 'no-store',
		'content-type': 'text/html; charset=utf-8',
	})
	reply.raw.write(`<!DOCTYPE html>
		<html lang="en">
			<head>
				<meta charset="UTF-8">
				<title>Document fetch crossing a navigation boundary</title>
				${agent}
			</head>
			<body>
				<p>Document fetch crossing a navigation boundary</p>
				<script>
					window.setTimeout(() => {
						location.hash = 'route-navigation'
					}, 100)
				</script>`)

	await new Promise((resolve) => setTimeout(resolve, 1000))
	reply.raw.end('</body></html>')
})

fastify.get<{
	Querystring: {
		beaconEndpoint?: string
		disableInstrumentation?: string
		forceSessionId?: string
		samplingRatio?: string
	}
}>('*', async (request, reply) => {
	const beaconUrl = new URL(`http://${request.headers.host}/api/v2/spans`)
	const defaultFile = '/artifacts/splunk-otel-web.js'

	const parsedUrl = new URL(request.url, `http://${request.host}`)
	const filePath = path.join(__dirname, '../tests', parsedUrl.pathname)

	if (fs.existsSync(filePath)) {
		return parsedUrl.pathname.endsWith('.ejs')
			? reply.viewAsync(parsedUrl.pathname, {
					renderAgent(userOpts = {}, noInit = false, file = defaultFile, cdnVersion = null) {
						const options: Record<string, unknown> = {
							applicationName: 'splunk-otel-js-dummy-app',
							beaconEndpoint: beaconUrl.toString(),
							bufferTimeout: GLOBAL_TEST_BUFFER_TIMEOUT,
							debug: true,
							exporter: { otlp: true },
							...userOpts,
						}

						const customOptions: Record<string, unknown> = {}
						if (typeof request.query.samplingRatio === 'string') {
							customOptions['samplingRatio'] = Number.parseFloat(request.query.samplingRatio)
						}

						if (typeof request.query.forceSessionId === 'string') {
							customOptions['forceSessionId'] = request.query.forceSessionId
						}

						if (typeof request.query.disableInstrumentation === 'string') {
							const instrumentations: Record<string, boolean> = {}
							request.query.disableInstrumentation.split(',').forEach((instrumentation) => {
								instrumentations[instrumentation] = false
							})
							options.instrumentations = instrumentations
						}

						if (typeof request.query.beaconEndpoint === 'string') {
							options.beaconEndpoint = request.query.beaconEndpoint
						}

						if (cdnVersion) {
							file = `https://cdn.observability.splunkcloud.com/o11y-gdi-rum/${cdnVersion}/splunk-otel-web.js`
						}

						return ejs.render(RENDER_AGENT_TEMPLATE, {
							customOptions: JSON.stringify(customOptions),
							file,
							noInit,
							options: JSON.stringify(options),
							otelApiGlobalsFile: '/artifacts/otel-api-globals.js',
						})
					},
				})
			: reply.sendFile(`${parsedUrl.pathname}`)
	} else {
		reply.status(404).send('Error: Invalid URL')
	}
})

const PORT = Number.parseInt(process.env.PORT || '3000')

const start = async () => {
	try {
		await fastify.listen({ port: PORT })
		console.log('Server is running...')
	} catch (error) {
		fastify.log.error(error)
		process.exit(1)
	}
}

process.on('SIGINT', async () => {
	console.log('Shutting down server...')
	await fastify.close()
	process.exit(0)
})

void start()
