import { once } from "node:events";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog, digest } from "../dist/catalog.js";
import { createHttpServer } from "../dist/http.js";

const token = "a".repeat(43);
const privateToken = "b".repeat(43);
const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const fixture = readFileSync(new URL("../fixtures/review.html", import.meta.url), "utf8");
const pins = { sdkVersion: "0.2.2", profileId: "meadow", profileVersion: "1.0.0", target: "html", theme: "light" };
const privateProfile = {
  schemaVersion: 1, id: "private-test", version: "1.0.0", sdkVersions: [pins.sdkVersion],
  themes: { light: {} }, assets: ["theme"], extensions: [], examples: [], rules: [],
};
let endpoint;
let server;
let stdio;
let remote;
let privateClient;

function client() {
  return new Client({ name: "accelerate-integration", version: "1.0.0" }, { versionNegotiation: { mode: "auto" } });
}
function credential(id, secret, profiles) {
  return { id, hash: Buffer.from(digest(secret), "hex"), profileKeys: new Set(profiles) };
}
async function connectRemote(secret) {
  const remoteClient = client();
  await remoteClient.connect(new StreamableHTTPClientTransport(endpoint, {
    requestInit: { headers: { Authorization: "Bearer " + secret } },
  }));
  return remoteClient;
}
async function call(client, name, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  expect(result.isError).toBeFalsy();
  expect(JSON.parse(result.content[0].text)).toEqual(result.structuredContent);
  return result.structuredContent;
}

beforeAll(async () => {
  server = createHttpServer({
    catalog: new Catalog([privateProfile]), path: "/design",
    credentials: [credential("public", token, []), credential("private", privateToken, ["private-test@1.0.0"])],
    allowedHosts: ["127.0.0.1"], allowedOrigins: [],
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  endpoint = new URL("http://127.0.0.1:" + server.address().port + "/design");
  stdio = client();
  await stdio.connect(new StdioClientTransport({ command: process.execPath, args: [cli, "stdio"], stderr: "pipe" }));
  remote = await connectRemote(token);
  privateClient = await connectRemote(privateToken);
});

afterAll(async () => {
  try {
    await Promise.all([stdio?.close(), remote?.close(), privateClient?.close()]);
  } finally {
    if (server?.listening) {
      server.close();
      server.closeAllConnections();
      await once(server, "close");
    }
  }
});

describe("Accelerate MCP over stdio and Streamable HTTP", () => {
  it("allows anonymous clients to discover only public profiles when enabled", async () => {
    const openServer = createHttpServer({
      catalog: new Catalog([privateProfile]), path: "/design", allowAnonymous: true,
      credentials: [credential("private", privateToken, ["private-test@1.0.0"])],
      allowedHosts: ["127.0.0.1"], allowedOrigins: [],
    }).listen(0, "127.0.0.1");
    await once(openServer, "listening");
    const url = new URL("http://127.0.0.1:" + openServer.address().port + "/design");
    const anonymous = client();
    try {
      await anonymous.connect(new StreamableHTTPClientTransport(url));
      expect((await anonymous.listTools()).tools).toHaveLength(8);
      const profiles = await call(anonymous, "list_profiles", { sdkVersion: pins.sdkVersion });
      expect(JSON.stringify(profiles)).toContain("baseline");
      expect(JSON.stringify(profiles)).not.toContain("private-test");
      const invalid = await fetch(url, {
        method: "POST",
        headers: { Authorization: "Bearer invalid", "Content-Type": "application/json" },
        body: "{}",
      });
      expect(invalid.status).toBe(401);
    } finally {
      await anonymous.close();
      openServer.close();
      openServer.closeAllConnections();
      await once(openServer, "close");
    }
  });

  it("initializes, advertises the same schemas, reads versioned resources and retrieves the portable prompt", async () => {
    const [localTools, httpTools] = await Promise.all([stdio.listTools(), remote.listTools()]);
    expect(localTools).toEqual(httpTools);
    expect(localTools.tools).toHaveLength(8);
    for (const tool of localTools.tools) {
      expect(tool.inputSchema).toMatchObject({ type: "object", additionalProperties: false });
      expect(tool.outputSchema).toMatchObject({ type: "object", additionalProperties: false });
    }
    const local = await stdio.listResources();
    expect(await remote.listResources()).toEqual(local);
    const base = "accelerate://catalog/v1/0.2.2/meadow/1.0.0/html/light/";
    for (const path of ["manifest", "tokens", "conventions", "components/button", "examples/button"]) {
      const request = { uri: base + path };
      expect(local.resources.map(({ uri }) => uri)).toContain(request.uri);
      const content = await stdio.readResource(request);
      expect(await remote.readResource(request)).toEqual(content);
      expect(JSON.parse(content.contents[0].text).resolved).toMatchObject(pins);
    }
    expect(await remote.listPrompts()).toEqual(await stdio.listPrompts());
    expect(await remote.getPrompt({ name: "author_prototype" })).toEqual(await stdio.getPrompt({ name: "author_prototype" }));
  });

  it("completes the same tool-first authoring workflow over both transports", async () => {
    const operations = [
      ["get_manifest", pins], ["list_profiles", { sdkVersion: pins.sdkVersion }],
      ["list_components", pins], ["get_design_tokens", pins],
      ["get_component_spec", { ...pins, componentId: "button" }],
      ["get_component_examples", { ...pins, componentId: "button" }],
      ["validate_prototype", { ...pins, html: fixture }], ["bundle_prototype", { ...pins, html: fixture }],
    ];
    for (const [name, args] of operations) {
      const [local, http] = await Promise.all([call(stdio, name, args), call(remote, name, args)]);
      expect(http).toEqual(local);
      if (name === "validate_prototype") expect(http).toMatchObject({ valid: true, requiredAssets: ["theme", "disclosure"] });
      if (name === "bundle_prototype") {
        expect(http.result.ok).toBe(true);
        expect(http.result.sha256).toBe(digest(http.result.html));
        expect(http.result.html).toContain("Content-Security-Policy");
        expect(http.result.html).not.toMatch(/<script src|<link |https?:\/\//);
      }
    }
  });

  it("rejects wrong schemas, unsupported choices, oversized UTF-8 and arbitrary file paths", async () => {
    for (const client of [stdio, remote]) {
      for (const [name, args] of [
        ["get_manifest", { target: "angular" }],
        ["get_manifest", { theme: "unlisted" }],
        ["get_design_tokens", { path: "../../theme.css" }],
        ["bundle_prototype", { html: fixture, assetIds: ["../../theme.css"] }],
        ["validate_prototype", { html: "a".repeat(24700) }],
      ]) {
        const result = await client.callTool({ name, arguments: args });
        expect(result.isError).toBe(true);
      }
      const badComponent = await client.callTool({ name: "get_component_spec", arguments: { componentId: "unknown" } });
      expect(badComponent.structuredContent.error.code).toBe("UNSUPPORTED_COMPONENT");
      const tooLarge = await client.callTool({ name: "validate_prototype", arguments: { html: "🍀".repeat(7000) } });
      expect(tooLarge.structuredContent.error.code).toBe("INPUT_TOO_LARGE");
    }
  });

  it("keeps private profiles and resources isolated between authenticated callers", async () => {
    expect((await call(privateClient, "list_profiles")).profiles.map(({ id }) => id)).toContain("private-test");
    expect((await call(remote, "list_profiles")).profiles.map(({ id }) => id)).not.toContain("private-test");
    const args = { profileId: "private-test", profileVersion: "1.0.0" };
    const uri = "accelerate://catalog/v1/0.2.2/private-test/1.0.0/html/light/tokens";
    const privateResult = await call(privateClient, "get_design_tokens", args);
    expect(privateResult.resolved.profileId).toBe("private-test");
    await expect(privateClient.readResource({ uri })).resolves.toMatchObject({ contents: [{ uri }] });
    await expect(remote.readResource({ uri })).rejects.toThrow();
    const denied = await remote.callTool({ name: "get_design_tokens", arguments: args });
    const missing = await remote.callTool({ name: "get_design_tokens", arguments: { profileId: "missing" } });
    expect(denied.structuredContent).toEqual(missing.structuredContent);
    expect(await privateClient.readResource({ uri })).toBeTruthy();
  });

  it("authenticates HTTP, rejects unexpected origins and paths, and caps HTTP request bodies", async () => {
    const authorization = "Bearer " + token;
    expect((await fetch(endpoint, { method: "POST" })).status).toBe(401);
    expect((await fetch(endpoint, { method: "POST", headers: { authorization, Origin: "https://unexpected.invalid" } })).status).toBe(403);
    expect((await fetch(new URL("/wrong", endpoint), { method: "POST", headers: { authorization } })).status).toBe(404);
    expect((await fetch(endpoint, { headers: { authorization } })).status).toBe(405);
    const response = await fetch(endpoint, { method: "POST", headers: {
      authorization, "Content-Type": "application/json", Accept: "application/json, text/event-stream",
    }, body: "x".repeat(200 * 1024) });
    expect(response.status).toBe(413);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("serves the complete workflow under Glean's documented 2025-06-18 revision", async () => {
    let sequence = 0;
    async function post(method, params = {}, notification = false) {
      const response = await fetch(endpoint, {
        method: "POST", headers: {
          Authorization: "Bearer " + token, Accept: "application/json, text/event-stream",
          "Content-Type": "application/json", "MCP-Protocol-Version": "2025-06-18",
        },
        body: JSON.stringify({ jsonrpc: "2.0", ...(!notification && { id: ++sequence }), method, params }),
      });
      if (notification) return expect(response.status).toBe(202);
      expect(response.ok).toBe(true);
      const body = await response.text();
      const json = body.startsWith("{") ? JSON.parse(body) : JSON.parse(body.split("\n").find((line) => line.startsWith("data: ")).slice(6));
      expect(json.error).toBeUndefined();
      return json.result;
    }
    const init = await post("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "legacy-test", version: "1.0.0" } });
    expect(init.protocolVersion).toBe("2025-06-18");
    await post("notifications/initialized", {}, true);
    expect((await post("tools/list")).tools).toHaveLength(8);
    const tool = async (name, args) => {
      const result = await post("tools/call", { name, arguments: args });
      expect(result.isError).toBeFalsy();
      return JSON.parse(result.content[0].text);
    };
    expect((await tool("get_manifest", pins)).resolved).toMatchObject(pins);
    expect((await tool("get_component_examples", { ...pins, componentId: "button" })).examples).toHaveLength(2);
    expect((await tool("validate_prototype", { ...pins, html: fixture })).valid).toBe(true);
    const { result } = await tool("bundle_prototype", { ...pins, html: fixture });
    expect(result.ok).toBe(true);
    expect(digest(result.html)).toBe(result.sha256);
  });

  it("exits when the stdio input closes without writing operational logs to stdout", async () => {
    const child = spawn(process.execPath, [cli, "stdio"], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stdin.end();
    const [code] = await once(child, "close");
    expect(code).toBe(0);
    expect(stdout).toBe("");
  });
});
