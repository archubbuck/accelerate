import { createServer, type IncomingMessage } from "node:http";
import { hostHeaderValidation, toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler, type AuthInfo } from "@modelcontextprotocol/server";
import type { Catalog } from "./catalog.js";
import { authenticate, maxRequestBytes, type Credentials } from "./config.js";
import { maxOutputBytes } from "./prototype.js";
import { buildServer } from "./server.js";

type HttpOptions = {
  catalog: Catalog;
  credentials: Credentials;
  allowAnonymous?: boolean;
  path: string;
  allowedHosts: string[];
  allowedOrigins: string[];
  requestBytes?: number;
  outputBytes?: number;
  concurrentRequests?: number;
};

export function createHttpServer(options: HttpOptions) {
  if (!/^\/[a-zA-Z0-9/_-]*[a-zA-Z0-9_-]$/.test(options.path)) throw new Error("Invalid HTTP endpoint path.");
  if (!options.allowedHosts.length) throw new Error("At least one allowed HTTP hostname is required.");
  for (const origin of options.allowedOrigins) {
    if (new URL(origin).origin !== origin || !/^https?:\/\//.test(origin)) throw new Error("Invalid allowed Origin.");
  }
  const hostAllowed = hostHeaderValidation(options.allowedHosts);
  const maxRequestBodySize = options.requestBytes ?? maxRequestBytes;
  const credentials = new Map(options.credentials.map((item) => [item.id, item]));
  const empty = { profileKeys: new Set<string>() };
  const reportError = () => console.error("Accelerate MCP HTTP exchange failed.");
  const mcp = createMcpHandler(({ authInfo }) =>
    buildServer(options.catalog, credentials.get(authInfo?.clientId ?? "") ?? empty, options.outputBytes ?? maxOutputBytes), {
    legacy: "stateless", maxRequestBodySize, maxSubscriptions: 1, onerror: reportError,
  });
  const adapter = toNodeHandler(mcp, { maxRequestBodySize, onerror: reportError });
  let active = 0;
  const server = createServer({ requestTimeout: 15_000, maxHeaderSize: 8192 }, (request, response) => {
    response.setHeader("Cache-Control", "private, no-store");
    if (request.url !== options.path) return response.writeHead(404).end();
    if (!hostAllowed(request, response)) return;
    const origin = request.headers.origin;
    if (origin !== undefined && !options.allowedOrigins.includes(origin)) return response.writeHead(403).end();
    const principal = authenticate(request.headers.authorization, options.credentials);
    if (!principal && (!options.allowAnonymous || request.headers.authorization !== undefined)) {
      return response.writeHead(401, { "WWW-Authenticate": 'Bearer realm="Accelerate MCP"' }).end();
    }
    if (request.method !== "POST") return response.writeHead(405, { Allow: "POST" }).end();
    if (active >= (options.concurrentRequests ?? 16)) return response.writeHead(503, { "Retry-After": "1" }).end();
    active++;
    response.once("close", () => { active--; });
    response.setTimeout(20_000, () => response.destroy());
    const authenticated: IncomingMessage & { auth?: AuthInfo } = request;
    // The SDK uses the validated client ID only. The bearer credential stays at the HTTP boundary.
    if (principal) authenticated.auth = { token: "", clientId: principal.id, scopes: [] };
    delete request.headers.authorization;
    void adapter(authenticated, response);
  });
  server.headersTimeout = 10_000;
  server.once("close", () => { void mcp.close(); });
  return server;
}
