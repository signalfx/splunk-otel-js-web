# Migrate to OpenTelemetry JavaScript SDK 3

Splunk Browser RUM and its Session Replay recorder move to OpenTelemetry SDK 3 and API 1.10. Load matching agent and recorder versions. Standard `SplunkRum.init()` settings and the agent's built-in sampling and exporter options carry forward.

## Update custom tracing code

- Import trace SDK classes and types from `@opentelemetry/sdk-trace`. Construct processors with an options object, such as `new SimpleSpanProcessor({ exporter })` or `new BatchSpanProcessor({ exporter, scheduledDelayMillis: 1000 })`. Use `tracer.startSpan()` to create spans.
- Read a span's parent ID from `span.parentSpanContext?.spanId` and its instrumentation from `span.instrumentationScope`. OpenTelemetry API 1.10 types attribute values as `unknown`. Narrow values before calling string or array methods in custom processors, samplers, and serialization hooks.
- Set span status to `OK` once the operation has succeeded. The SDK keeps `OK` even if a later call sets `ERROR`, and setting `UNSET` leaves the existing status in place.
- Configure custom processors through the top-level `spanProcessors` array in `SplunkRum.init()`. Keep a reference to your own processors for lifecycle operations. Read resource attributes through `SplunkRum.resource`. For custom SDK resources, use `resourceFromAttributes()`, `defaultResource()`, or `emptyResource()`.
- Move `tracer.generalLimits` and any span limits supplied through browser `window.OTEL_*` settings into `tracer.spanLimits`. Pass a per-call timeout to `provider.forceFlush({ timeoutMillis })` in place of `tracer.forceFlushTimeoutMillis`. Configure batching on processors you create.

## Check browser instrumentation and export

- The Fetch response hook receives the application's `Response`. Use status and headers in the hook. Read the body in application code that already owns and parses the response.
- Existing serialization hooks can keep redacting `http.url` for agent-generated document, Fetch, and XHR spans. The agent exports a single request URL for those spans. Review custom instrumentation for other URL attributes it sets, including `location.href` or `url.full`.
- OTLP remains the default for realm-based configuration. Custom Zipkin endpoints and existing exporter selection continue to work.

## Check shared pages and builds

- When your application also installs OpenTelemetry, align the browser API copies to 1.10 and choose one owner for global trace, context, and propagation registration. A registry created earlier by API 1.9 can prevent API 1.10 from registering. Let the agent call registration during `init()` when it owns the globals. An application that owns its own provider can register it using the OpenTelemetry API.
- Use Node.js 22.15.0 or later for SDK 3 build tooling. Use public package imports with a toolchain that resolves package export maps. The agent continues to publish both ES module and CommonJS browser bundles.
- Verify automatic and manual spans, parent links, outbound redaction, and replay uploads on a representative page before rolling out the upgrade.

See the upstream [SDK 2 migration guide](https://github.com/open-telemetry/opentelemetry-js/blob/v2.0.0/doc/upgrade-to-2.x.md) and [SDK 3 migration guide](https://github.com/open-telemetry/opentelemetry-js/blob/v3.0.0/doc/3.x/migration-guide.md) for the full OpenTelemetry changes.
