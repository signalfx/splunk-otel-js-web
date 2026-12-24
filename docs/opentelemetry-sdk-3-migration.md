# Migrate custom OpenTelemetry code for Browser RUM agent v4

Splunk Browser RUM agent v4 and its Session Replay recorder move to OpenTelemetry SDK 3 and API 1.10. Load matching agent and recorder versions. Standard `SplunkRum.init()` settings and the agent's built-in sampling and exporter options carry forward. Review custom integrations in each of these three areas before upgrading.

## 1. Review `SplunkRum.init()` hooks and processors

- Read a span's parent ID from `span.parentSpanContext?.spanId` and its instrumentation from `span.instrumentationScope`. OpenTelemetry API 1.10 types attribute values as `unknown`; narrow values before calling string or array methods in samplers, processors, and serialization hooks.
- Set span status to `OK` once the operation has succeeded. The SDK keeps `OK` even if a later call sets `ERROR`, and setting `UNSET` leaves the existing status in place.
- Configure custom processors through the top-level `spanProcessors` array in `SplunkRum.init()`. Keep your processor reference for lifecycle operations; the agent no longer exposes provider processor mutation or lookup methods. Read agent resource attributes through `SplunkRum.resource`.
- Fetch response hooks receive the application's `Response`. Use status and headers in the hook; read the body in application code that owns and parses the response.
- Redact both `url.full` and `http.url` if the same sanitizer must support older and v4 agents. The v4 agent emits the stable `url.full` key. Also review other URL-valued attributes your application exports, including `location.href`. Attribute values may be `unknown`, so check the value type before passing it to a sanitizer.

## 2. Review other `SplunkRum` APIs and provider access

- The agent registers its own global provider, context manager, and propagator during initialization. If your application owns a separate SDK 3 provider, register those globals explicitly with `trace.setGlobalTracerProvider(provider)`,
  `context.setGlobalContextManager(contextManager)`, and `propagation.setGlobalPropagator(propagator)`. Do not call
  `WebTracerProvider.register()` on SDK 3 providers.
- Agent initialization owns context hooks, the span emitter, and provider resource/processor settings. Use `spanProcessors` for custom processors and `SplunkRum.resource` for the agent resource.
- The agent's page-hide flush uses its own processor. For processors you create, configure batch options on the processor and pass `{ timeoutMillis }` to each `forceFlush()` call; `forceFlushTimeoutMillis` is removed.
- Move span limits from `tracer.generalLimits` or browser `window.OTEL_*` settings into `tracer.spanLimits`. Set batch timing and queue limits on the processor you create.
- Custom subclasses of agent provider/exporter classes and direct Zipkin exporter integrations should be checked against the v4 public API. Zipkin support remains available in this agent version.

## 3. Review direct OpenTelemetry usage

- Import trace SDK classes and types from `@opentelemetry/sdk-trace`. Construct processors with an options object, such as `new SimpleSpanProcessor({ exporter })` or `new BatchSpanProcessor({ exporter, scheduledDelayMillis: 1000 })`. Use `tracer.startSpan()`; the SDK `Span` class is no longer available as a value.
- Replace `span.parentSpanId` with `span.parentSpanContext?.spanId` and `span.instrumentationLibrary` with `span.instrumentationScope`. Replace `IResource` with the `Resource` type and `new Resource(...)` with `resourceFromAttributes()`, `defaultResource()`, or `emptyResource()`.
- Import `AlwaysOnSampler` and `AlwaysOffSampler` from `@opentelemetry/sdk-trace`, not `@opentelemetry/core`. Use public package imports; deep imports are unsupported, and build tools must resolve package export maps.
- Use current HTTP semantic attributes such as `url.full`, `url.scheme`, `http.request.method`, and `http.response.status_code`. Fetch, XHR, and resource network spans no longer emit the legacy `http.method` or `http.status_code` aliases. Update custom instrumentation, queries, and exporters that read those attributes. The RUM backend continues to accept legacy names for existing data and query inputs. Update URL consumers to use `url.full`; older v3 spans may still carry `http.url`.
- When your application also installs OpenTelemetry, align browser API copies to 1.10 and choose one owner for global trace, context, and propagation registration. A registry created earlier by API 1.9 can prevent API 1.10 from registering. Verify page load order, manual-span correlation, and teardown on a shared page.
- Use Node.js 22.15.0 or later for SDK 3 build tooling. The agent continues to publish both ES module and CommonJS browser bundles.

## Breaking changes

These changes affect custom OpenTelemetry integrations. Standard `SplunkRum.init()` settings and the agent's built-in sampling and exporter options carry forward.

- Custom code using `span.parentSpanId`, `span.instrumentationLibrary`, the SDK `Span` class, `IResource`, or `new Resource(...)` must use the replacement APIs described above.
- Provider methods `addSpanProcessor()` and `getActiveSpanProcessor()`, provider `.resource`, `WebTracerProvider.register()`, `tracer.generalLimits`, and `tracer.forceFlushTimeoutMillis` are removed or unavailable in SDK 3. Browser `window.OTEL_*` defaults are removed; use `tracer.spanLimits` for span limits. Use the agent APIs and migration steps above.
- Agent initialization replaces custom `context.onBeforeContextStart`/`context.onBeforeContextEnd` hooks and `spanEmitter` settings. Move customization to supported init hooks and the top-level `spanProcessors` option.
- Processor and exporter constructors now take options objects. Code importing SDK classes from `sdk-trace-base` or `sdk-trace-web`, importing sampler classes from `@opentelemetry/core`, or relying on deep package paths must update to public SDK 3 exports.
- API 1.10 attribute values are typed `unknown`, so custom code must narrow values before using them as strings or arrays.
- Fetch response hooks no longer receive an isolated clone on the regular path. Reading the body in a hook can consume the application's response; use the hook only for metadata.
- Stable HTTP attribute names replace legacy names on spans. Sanitizers supporting mixed agent versions should cover both `url.full` and `http.url`; review `location.href` and other URL-valued attributes for sensitive data, along with custom exporters' URL-key assumptions.
- SDK 3 build tooling requires Node.js 22.15.0 or later. This is a tooling requirement; the browser support floor must be determined from the published agent's support policy.

Verify automatic and manual spans, parent links, outbound redaction, and replay uploads on a representative page before rolling out the upgrade.

See the upstream [SDK 2 migration guide](https://github.com/open-telemetry/opentelemetry-js/blob/v2.0.0/doc/upgrade-to-2.x.md) and [SDK 3 migration guide](https://github.com/open-telemetry/opentelemetry-js/blob/v3.0.0/doc/3.x/migration-guide.md) for the full OpenTelemetry changes.
