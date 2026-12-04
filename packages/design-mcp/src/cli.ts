import { writeFileSync } from "node:fs";
import { serveStdio, StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import * as z from "zod/v4";
import { DesignError, selection } from "./catalog.js";
import { integer, loadCatalog, maxRequestBytes, readBounded, readCredentials } from "./config.js";
import { createHttpServer } from "./http.js";
import { bundlePrototype, maxHtmlBytes, maxOutputBytes, validatePrototype } from "./prototype.js";
import { buildServer } from "./server.js";

function main(args: string[], env: NodeJS.ProcessEnv) {
  const [command, first, second, third] = args;
  const catalog = loadCatalog(env);
  if (command === "stdio" && args.length === 1) {
    serveStdio(() => buildServer(catalog, "local"), {
      transport: new StdioServerTransport(process.stdin, process.stdout, { maxBufferSize: maxRequestBytes }),
      maxSubscriptions: 1,
      onerror: () => console.error("Accelerate MCP stdio exchange failed."),
    });
  } else if (command === "http" && args.length === 1) {
    const credentialPath = env.ACCELERATE_MCP_CREDENTIALS_FILE;
    if (!credentialPath) throw new Error("Set ACCELERATE_MCP_CREDENTIALS_FILE before starting HTTP.");
    const csv = (value: string) => value.split(",").map((item) => item.trim()).filter(Boolean);
    const bind = env.ACCELERATE_MCP_BIND ?? "127.0.0.1";
    const port = integer(env.PORT, 8787, 1, 65535);
    const path = env.ACCELERATE_MCP_PATH ?? "/mcp";
    const server = createHttpServer({
      catalog, credentials: readCredentials(credentialPath, catalog), path,
      allowedHosts: csv(env.ACCELERATE_MCP_HOSTS ?? "localhost,127.0.0.1"),
      allowedOrigins: csv(env.ACCELERATE_MCP_ORIGINS ?? ""),
      requestBytes: integer(env.ACCELERATE_MCP_REQUEST_BYTES, maxRequestBytes, 1024, maxRequestBytes),
      outputBytes: integer(env.ACCELERATE_MCP_OUTPUT_BYTES, maxOutputBytes, 1024, maxOutputBytes),
      concurrentRequests: integer(env.ACCELERATE_MCP_CONCURRENCY, 16, 1, 64),
    });
    server.on("error", () => {
      console.error("Accelerate MCP could not start or serve HTTP.");
      process.exitCode = 1;
    });
    server.listen(port, bind, () => console.error(`Accelerate MCP listening on ${bind}:${port}${path}`));
    for (const signal of ["SIGTERM", "SIGINT"] as const) {
      process.once(signal, () => {
        server.close();
        server.closeAllConnections();
      });
    }
  } else if ((command === "validate" && first && args.length <= 3) ||
             (command === "bundle" && first && second && args.length <= 4)) {
    const raw = command === "bundle" ? third : second;
    const context = catalog.resolve(z.strictObject(selection).parse(raw ? JSON.parse(raw) : {}), "local");
    const html = readBounded(first, maxHtmlBytes);
    if (command === "validate") {
      const result = validatePrototype(html, context);
      console.log(JSON.stringify({ resolved: context.provenance, ...result }, null, 2));
      if (!result.valid) process.exitCode = 1;
    } else {
      const result = bundlePrototype(html, context, catalog);
      if (result.ok) {
        writeFileSync(second, result.html, { flag: "wx" });
        const { html: _html, ...summary } = result;
        console.log(JSON.stringify({ resolved: context.provenance, ...summary }, null, 2));
      } else {
        console.log(JSON.stringify({ resolved: context.provenance, ...result }, null, 2));
        process.exitCode = 1;
      }
    }
  } else {
    throw new Error('Usage: cli.js stdio | http | validate INPUT [SELECTION_JSON] | bundle INPUT OUTPUT [SELECTION_JSON]');
  }
}

try {
  main(process.argv.slice(2), process.env);
} catch (error) {
  console.error(error instanceof DesignError ? error.code + ": " + error.message :
    error instanceof z.ZodError ? "Invalid profile or configuration schema: " + error.issues.map((issue) => issue.path.join(".")).join(", ") :
    error instanceof Error ? error.message : "Accelerate MCP startup failed.");
  process.exitCode = 1;
}
