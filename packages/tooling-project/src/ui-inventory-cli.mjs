#!/usr/bin/env node
import { parseArgs } from "node:util";
import { inventoryUi } from "./ui-inventory.mjs";

try {
  const { values } = parseArgs({ options: {
    root: { type: "string", default: "." },
    scope: { type: "string" },
    json: { type: "boolean" },
    help: { type: "boolean" },
  } });
  if (values.help) {
    console.log("accelerate-ui-inventory [--root project] [--scope path] [--json]");
  } else {
    const report = await inventoryUi(values.root, values.scope);
    if (values.json) console.log(JSON.stringify(report, null, 2));
    else {
      console.log(report.findings.length + " table findings (static analysis)");
      for (const finding of report.findings) {
        console.log(`${finding.path}:${finding.line}:${finding.column}  ${finding.framework} ${finding.tag}  ${finding.recommendation ?? finding.kind} [${finding.evidence.join(", ")}]`);
      }
      for (const group of report.consolidationCandidates) {
        console.log("Review together: " + group.locations.map(item => item.path + ":" + item.line).join(", "));
      }
      for (const diagnostic of report.diagnostics) console.log(diagnostic.path + "  " + diagnostic.code);
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
