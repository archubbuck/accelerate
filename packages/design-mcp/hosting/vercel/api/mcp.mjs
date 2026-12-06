import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadCatalog, readCredentials } from "../dist/config.js";
import { createHttpServer } from "../dist/http.js";

const path = "/mcp";
let server;

function initialize() {
  const credentialsJson = process.env.ACCELERATE_MCP_CREDENTIALS_JSON;
  const allowedHosts = process.env.ACCELERATE_MCP_HOSTS?.split(",").map(host => host.trim()).filter(Boolean);
  if (!allowedHosts?.length) {
    throw new Error("Accelerate MCP requires an explicit host allowlist.");
  }

  const catalog = loadCatalog(process.env);
  const options = { catalog, path, allowedHosts, allowedOrigins: [], allowAnonymous: true };
  if (!credentialsJson) return createHttpServer({ ...options, credentials: [] });

  const temp = mkdtempSync(join(tmpdir(), "accelerate-mcp-"));
  try {
    const file = join(temp, "credentials.json");
    writeFileSync(file, credentialsJson, { mode: 0o600 });
    return createHttpServer({ ...options, credentials: readCredentials(file, catalog) });
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

export default function handler(request, response) {
  try {
    server ??= initialize();
  } catch {
    console.error("Accelerate MCP server configuration is invalid.");
    return response.writeHead(503, { "Cache-Control": "no-store" }).end();
  }

  if (request.url === "/api/mcp") request.url = path;
  server.emit("request", request, response);
}
