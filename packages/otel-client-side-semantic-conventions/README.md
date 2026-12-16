# OpenTelemetry client-side semantic convention constants

This private workspace package contains TypeScript constants generated with
Weaver from the pinned
[`open-telemetry/semantic-conventions-client-side`](https://github.com/open-telemetry/semantic-conventions-client-side)
registry. It is bundled into the JS Web packages and is not published
separately.

The source commit and Weaver version are pinned in
[`scripts/semconv/client-side/versions.env`](../../scripts/semconv/client-side/versions.env).
To refresh the generated files after changing that pin, run:

```sh
pnpm semconv:client-side:generate
```

Core OpenTelemetry attributes should continue to come from
`@opentelemetry/semantic-conventions`; this package contains only attributes
defined by the client-side registry.
