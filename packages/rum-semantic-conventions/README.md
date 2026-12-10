# Splunk RUM semantic convention constants

This private workspace package contains TypeScript constants generated from
the public [`signalfx/rum-semantic-conventions`](https://github.com/signalfx/rum-semantic-conventions)
registry. It is bundled into the JS Web packages and is not published separately.

The source commit and Weaver version are pinned in
[`scripts/semconv/versions.env`](../../scripts/semconv/versions.env). To refresh
the generated files after changing that pin, run:

```sh
./scripts/semconv/generate.sh
```

OpenTelemetry-owned attributes should come from
`@opentelemetry/semantic-conventions`; this package contains only attributes
defined by the Splunk RUM registry.
