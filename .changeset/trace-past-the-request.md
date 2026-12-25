---
'@abide/abide': minor
---

Tracing goes past the request. A `job`'s run is a trace of its own: `trace()`, `trace.span` and `trace.headers` work in it, its log lines carry it, and an OTLP exporter is sent its span. `abide:job`, `abide:pipe` and `abide:fetch` in `DEBUG` write a span per run, per item and per `fetchAndHandle`, nested under what called them. A call through `handler.at`, or from a Mac or Linux build to the web build, carries its `traceparent`, so the two apps' lines are one trace (RULEBOOK 24.11, 24.12, 24.13, 16.143).
