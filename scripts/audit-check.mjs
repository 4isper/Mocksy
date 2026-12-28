#!/usr/bin/env node
/**
 * npm audit wrapper that fails on any advisory ID not in the known allowlist.
 *
 * The allowlist exists for unfixable transitive advisories (dev/build-time
 * tooling with no non-breaking fix upstream). Keep it empty whenever possible:
 * prefer bumping the parent dependency over allowlisting. The 2026-12 bump
 * (next 16.5.3, @huggingface/transformers 4.3.2, @lhci/cli 0.18, vitest 4.1.12,
 * happy-dom 21, sharp 0.35.6, qs 6.17.2) cleared every previously listed
 * advisory, so the list was pruned to zero.
 */
import { execFileSync } from "node:child_process";

const KNOWN = new Set([]);

function parseAudit(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

let data;
try {
  const stdout = execFileSync("npm", ["audit", "--json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  data = parseAudit(stdout);
} catch (err) {
  const stdout = typeof err.stdout === "string" ? err.stdout : "";
  data = parseAudit(stdout) ?? parseAudit(typeof err.stderr === "string" ? err.stderr : "");
}
if (!data) {
  console.error("npm audit failed");
  process.exit(1);
}

const found = new Set();
for (const info of Object.values(data.vulnerabilities ?? {})) {
  for (const via of info.via ?? []) {
    if (typeof via === "object" && via.url) {
      const id = via.url.split("/").pop();
      if (id) found.add(id);
    }
  }
}

const unknown = [...found].filter((id) => !KNOWN.has(id)).sort();
if (unknown.length > 0) {
  console.error(`audit FAIL: ${unknown.length} advisory(ies) not in allowlist: ${unknown.join(", ")}`);
  process.exit(1);
}

console.log(`audit ok: ${found.size} known advisory(ies), no new ones.`);
