import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { setImmediate } from "node:timers/promises";
import test from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "@angular/compiler";
import { createEnvironmentInjector, runInInjectionContext } from "@angular/core";
import { injectLogger, provideLogging } from "@acceleratorsdk/angular/logging";
import { AuthorizationProvider, Can } from "@acceleratorsdk/react/authorization";
import { LoggingProvider, useLogger } from "@acceleratorsdk/react/logging";
import { createLogger, createMemoryTransport } from "@acceleratorsdk/observability/logging";
import { createNodeLogger, runWithLogContext } from "@acceleratorsdk/observability/logging/node";
import { createOtelTransport } from "@acceleratorsdk/observability/logging/otel";

test("packed React bindings use the host logger and default to denied before permissions load", () => {
  const transport = createMemoryTransport();
  const logger = createLogger({ service: "react-consumer", transports: [transport] });
  const client = { async load() { return { userId: "reviewer", permissions: [], roles: [] }; } };
  function PermissionPanel() {
    useLogger("permission-panel").info("Access checked");
    return h(Can, { permission: "settings.manage", fallback: "Restricted" }, "Manage access");
  }
  const view = renderToStaticMarkup(h(LoggingProvider, { logger },
    h(AuthorizationProvider, { client }, h(PermissionPanel))));
  assert.equal(view, "Restricted");
  assert.equal(transport.entries[0].context.component, "permission-panel");
});

test("packed Angular logging provides an injectable scoped logger", () => {
  const transport = createMemoryTransport();
  const injector = createEnvironmentInjector([
    provideLogging({ service: "angular-consumer", transports: [transport] }),
  ]);
  try {
    runInInjectionContext(injector, () => injectLogger("board").warn("Storage unavailable"));
    assert.equal(transport.entries[0].context.component, "board");
    assert.equal(transport.entries[0].level, "warn");
  } finally {
    injector.destroy();
  }
});

test("packed Node logging isolates concurrent HTTP request correlation and forwards records to OpenTelemetry", async () => {
  const transport = createMemoryTransport();
  const records = [];
  const logger = createNodeLogger({
    service: "http-consumer",
    transports: [transport, createOtelTransport({ logger: { emit: event => records.push(event) } })],
  });
  const server = createServer((request, response) => {
    const correlationId = request.headers["x-correlation-id"];
    void runWithLogContext({ correlationId }, async () => {
      await setImmediate();
      logger.info("Request handled", { path: request.url, password: "private" });
      response.setHeader("x-correlation-id", correlationId);
      response.end();
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const { port } = server.address();
    await Promise.all(["request-a", "request-b"].map(async id => {
      const result = await fetch("http://127.0.0.1:" + port + "/" + id, { headers: { "x-correlation-id": id } });
      assert.equal(result.headers.get("x-correlation-id"), id);
      await result.text();
    }));
    await logger.flush();
    assert.equal(transport.entries.length, 2);
    assert.equal(records.length, 2);
    for (const event of [...transport.entries.map(entry => entry.context), ...records.map(record => record.attributes)]) {
      assert.equal(event.path, "/" + event.correlationId);
      assert.equal(event.password, "[REDACTED]");
    }
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
