# Accelerate Design MCP client setup

The design MCP is built from the Accelerate workspace. The [package README](../packages/design-mcp/README.md) covers the catalog, profile schema, tool contracts and local commands. The [authoring instructions and smoke test](../packages/design-mcp/config/authoring.md) can be used in either client.

## Hosted public endpoint

Connect to `https://acceleratorsdk.com/api/mcp` using Streamable HTTP. The public catalog accepts anonymous requests. In VS Code, add this entry to `.vscode/mcp.json` under `servers`. In Glean, select **Streaming HTTP** and **None** for authentication.

```json
{
  "servers": {
    "accelerateDesign": {
      "type": "http",
      "url": "https://acceleratorsdk.com/api/mcp"
    }
  }
}
```

The public Vercel project uses the [hosted wrapper](../packages/design-mcp/hosting/vercel). Copy that directory and the package’s compiled `dist/` into a standalone staging directory, then deploy that directory to the existing MCP project. Set `ACCELERATE_MCP_HOSTS` to the hostnames accepted by the wrapper. Optional `ACCELERATE_MCP_CREDENTIALS_JSON` contains credential digests and exact private profile grants for keyed clients. Anonymous clients receive only the shipped public profiles. Existing self-hosted CLI deployments continue to require credentials.

## VS Code

The setup below follows the native Copilot MCP configuration documented for VS Code 1.149.0, released December 2, 2026. The local protocol tests use MCP TypeScript client 2.4.0. Live VS Code verification was skipped for this release. [VS Code release notes](https://code.visualstudio.com/updates/v1_149) · [Configuration reference](https://code.visualstudio.com/docs/agents/reference/mcp-configuration)

1. Install Node 24 and pnpm 9.15.4 in the environment where Copilot runs. Build from the repository root with `pnpm install --no-frozen-lockfile` and `pnpm --filter @accelerate/design-mcp... build`.
2. Open the checkout in VS Code and select the Copilot harness. Set `ACCELERATE_REPO_ROOT` to the absolute checkout path in the environment launching it. Copy the [stdio example](../packages/design-mcp/config/vscode-stdio.mcp.json) into workspace-root `.mcp.json` or merge its server entry with your existing configuration. For a personal configuration, use **Copilot Global**. On a remote workspace, build and configure where the harness runs.
3. Review the command and configure Workspace Trust for your checkout. Run **Chat: Open Customizations** and open **MCP Servers**, or run **MCP: List Servers** from the intended session. Select `accelerateDesign` and confirm discovery of the eight tools. Apply tool permissions for the current session. If the server is missing, check the Copilot configuration destination, managed MCP policy, workspace trust and server output. If launch fails, check Node, the path and the compiled `dist/cli.js`.
4. Paste the [smoke-test request](../packages/design-mcp/config/authoring.md#smoke-test-request). Confirm the manifest pins, retrieval calls, validation and bundle in the tool trace. Save the asset exactly as returned, compare its digest, and open it offline in a browser. Keep the tool trace and screenshots for live acceptance.

For remote access, use the [HTTP example](../packages/design-mcp/config/vscode-http.mcp.json) and replace the placeholder with the approved endpoint. Inject `ACCELERATE_MCP_API_KEY` into the Copilot execution environment. For a locally configured adopter profile, add `ACCELERATE_MCP_PROFILES_FILE` to the stdio process environment using an operator-owned path. The local server exposes profiles from that configured file to its local client. Profile selection still occurs through the tool arguments.

## Glean deployment and registration

Glean's documented custom-server flow accepts MCP revision 2025-06-18 over **Streaming HTTP**, with **API Key** authentication using Bearer by default. Documentation was checked December 3, 2026. Glean also describes OAuth options. This server integrates through the configurable API Key option. Each configured key is a connection identity with its own exact profile grants. Glean's documentation does not specify every accepted JSON Schema keyword or maximum tool payload. Discovery, schema handling and unmodified HTML delivery still require a real tenant test. [Glean remote MCP setup](https://docs.glean.com/administration/tools/connect-remote-mcp-servers-to-glean)

### Build and operate the endpoint

Build the service in the workspace, then install the package archive and its production dependencies into a standalone deployment directory.

```sh
pnpm install --no-frozen-lockfile
pnpm --filter @accelerate/design-mcp... build
deployment=/path/to/new/accelerate-mcp
mkdir -p "$deployment"
archive=$(npm pack ./packages/design-mcp --ignore-scripts --pack-destination "$deployment")
npm install --prefix "$deployment" --omit=dev "$deployment/$archive"
```

Transfer the full deployment directory to the Node host or preserve it in your existing packaging pipeline. Run Node 22 or 24 on the target platform. The service and its production dependencies live under `node_modules` in the deployment directory. Configure a reverse proxy or ingress to provide HTTPS and forward the intended Host header and authentication to the adapter. Keep the plain HTTP process on loopback or on a protected internal hop. Disable intermediary response caching. For private network deployments, the networking operator and Glean Solutions Engineer must establish approved reachability before registration.

Create a unique, random base64url API key of 32 bytes or more per connection, for example with Node's `randomBytes(32).toString("base64url")`. Keep the raw key in the client's secret store. Add the lowercase SHA-256 digest of the exact key string to an operator-owned file based on [credentials.example.json](../packages/design-mcp/config/credentials.example.json). The server checks the key on each request and only exposes private profiles whose exact `id@version` is granted by that key. An empty grant list gives access to the shipped profiles. Use separate connection identities for cohorts with different profile access. Glean admins should assign each shared connection to groups entitled to everything granted to that credential. For per-user authorization beyond those groups, use an operator-approved upstream identity integration and a credential strategy that preserves that isolation.

| Environment variable | Purpose |
| --- | --- |
| `ACCELERATE_MCP_CREDENTIALS_FILE` | Required for HTTP. Path to the JSON array of credential digests and profile grants |
| `ACCELERATE_MCP_PROFILES_FILE` | Optional operator-owned JSON array of private profiles |
| `ACCELERATE_MCP_ASSETS_FILE` | Optional operator-owned JSON array of reviewed PNG and WOFF2 assets with hashes and license declarations |
| `ACCELERATE_MCP_BIND` | Bind address. Defaults to `127.0.0.1` |
| `PORT` | Defaults to `8787` |
| `ACCELERATE_MCP_PATH` | Defaults to `/mcp` |
| `ACCELERATE_MCP_HOSTS` | Comma-separated hostname allowlist. Defaults to `localhost,127.0.0.1`. Match the Host observed behind the proxy |
| `ACCELERATE_MCP_ORIGINS` | Exact, comma-separated Origin values. Defaults to empty. Server-to-server requests without Origin are accepted after authentication |
| `ACCELERATE_MCP_REQUEST_BYTES` | JSON envelope bound in bytes. Defaults to 196608 |
| `ACCELERATE_MCP_OUTPUT_BYTES` | HTML output bound in bytes. Defaults to 49152 |
| `ACCELERATE_MCP_CONCURRENCY` | Simultaneous request limit. Defaults to 16 |

From the deployment directory, set the required environment variables and run:

```sh
node node_modules/@accelerate/design-mcp/dist/cli.js http
```

Use your secret manager for the credential material, restrict access to the operator files and restart the process after credential or profile changes. The endpoint uses stateless Streamable HTTP. Confirm from an authorized network that MCP Inspector can initialize, list eight tools and call `get_manifest` on the configured HTTPS URL. A plain GET to the MCP path returns 405 after authentication. HTTP 401 indicates a missing or invalid bearer credential. HTTP 403 indicates a rejected Host or Origin. Use the server's stderr for operational diagnostics and redact credentials and profile content from shared traces.

### Register and verify in Glean

1. In the Glean **Admin console → Platform → Tools**, under **Vendor Provided Tools (via MCP)**, choose **Add** and **Import tools from MCP server**.
2. Enter a name and description, provide the full HTTPS MCP URL, choose **Streaming HTTP**, and select **API Key**. Enter the raw key and use the default Bearer header. Choose **Connect to server**.
3. Select **Edit settings**. Enable the eight tools for **Agents**, and for **Glean** if using chat. Apply the intended creator or group restrictions and save.
4. In Agent Builder, add a **Plan and execute** step with the imported tools. Use the [Glean authoring template and smoke-test prompt](../packages/design-mcp/config/authoring.md#glean-agent-builder-instructions). Confirm discovery, profile pins, examples, located validation and bundling in the execution trace. Test with an authorized non-admin user and verify that a user outside the assigned group cannot access the connection.
5. Save the exact `result.html` as a file, compare the SHA-256 with the tool response, then open it outside Glean in an offline browser. At narrow and wide widths, verify keyboard focus, activation and page layout. Capture tool results and screenshots without showing credentials or private profile data.

The tool returns HTML bytes as a JSON string value, with the digest and length, so the output can be saved anywhere. If Glean's chat or attachment path changes or truncates the bytes, retrieve the exact tool result through an authorized export if available. Alternatively, repeat the same pinned `bundle_prototype` request against the same HTTPS server from an authorized MCP client and write the returned string to an HTML file. If the tenant can export only the original markup, the local CLI can bundle that markup using the same SDK and authorized profile. A live run is complete only when an exported file passes the integrity and offline checks.

### Operator dependencies

A hosting operator must run the portable artifact behind an approved HTTPS endpoint. A Glean admin must register the server, assign access and run the tenant test. Live Glean verification was skipped for this release. The local protocol test exercises the complete tool workflow with a 2025-06-18 client fixture.
