import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evaluate } from "./gates.mjs";
import { tavilySearch, boxFileBrief } from "./connectors.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const statePath = path.join(root, "data", "state.json");
const briefsDir = path.join(root, "briefs");

export async function loadProfile() {
  return JSON.parse(await readFile(path.join(root, "profile.json"), "utf8"));
}
async function loadState() {
  if (!existsSync(statePath)) return { seen: {}, runs: [] };
  return JSON.parse(await readFile(statePath, "utf8"));
}
async function saveState(state) {
  await mkdir(path.dirname(statePath), { recursive: true });
  await writeFile(statePath, JSON.stringify(state, null, 2));
}
const keyOf = (url) => createHash("sha256").update(url.split(/[?#]/)[0].replace(/\/$/, "")).digest("hex").slice(0, 16);

export function briefMarkdown(find, gate, profile) {
  return `# ${find.title}\n\n` +
    `- Source: ${find.url}\n- Verdict: **${gate.verdict}** (score ${gate.score})\n` +
    `- Prize stated: ${gate.prizeUSD ? "$" + gate.prizeUSD.toLocaleString() : "not stated in source text"}\n` +
    `- Deadline stated: ${gate.deadline ? gate.deadline.slice(0, 10) : "not stated in source text"}\n` +
    (gate.reasons.length ? `- Scrapped because: ${gate.reasons.join("; ")}\n` : "") +
    (gate.checks.length ? `- Verify before applying: ${gate.checks.join("; ")}\n` : "") +
    `\n## Evidence (source excerpt)\n\n> ${(find.content || "").slice(0, 1200).replace(/\n/g, "\n> ")}\n\n` +
    `## Exact next step\n\n${gate.verdict === "SCRAP" ? "None. This lane is dead for this profile; the reason above is the record." : `Open the source, confirm the unverified items above against the official rules, then apply solo as ${profile.name}.`}\n`;
}

export async function runScout({ queries } = {}) {
  const profile = await loadProfile();
  const state = await loadState();
  const startedAt = new Date().toISOString();
  const finds = [];
  const errors = [];
  let source = null;

  for (const query of queries || profile.queries) {
    try {
      const out = await tavilySearch(query);
      if (out.source) source = out.source;
      if (!out.source) { errors.push(out.detail); break; }
      for (const r of out.results) {
        if (!r.url) continue;
        const key = keyOf(r.url);
        const gate = evaluate(r, profile);
        const isNew = !state.seen[key];
        finds.push({ key, title: r.title || r.url, url: r.url, content: (r.content || "").slice(0, 2000), query, isNew, ...gate });
        state.seen[key] = { title: r.title || r.url, url: r.url, firstSeen: state.seen[key]?.firstSeen || startedAt, verdict: gate.verdict };
      }
    } catch (e) {
      errors.push(`${query}: ${e.message}`);
    }
  }

  // Dedupe within the run, rank survivors first.
  const byKey = new Map(finds.map((f) => [f.key, f]));
  const ranked = [...byKey.values()].sort((a, b) => b.score - a.score);

  // File an evidence brief per survivor (PASS/CHECK); scrapped lanes keep
  // their reason in the run record so the demo shows judgement, not just wins.
  await mkdir(briefsDir, { recursive: true });
  for (const f of ranked.filter((x) => x.verdict !== "SCRAP")) {
    const md = briefMarkdown(f, f, profile);
    const filename = `${f.key}-${f.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 48)}.md`;
    await writeFile(path.join(briefsDir, filename), md);
    f.brief = filename;
    f.box = await boxFileBrief(filename, md);
  }

  const run = { startedAt, source, errors, total: ranked.length, new: ranked.filter((f) => f.isNew).length, finds: ranked };
  state.runs = [run, ...(state.runs || [])].slice(0, 20);
  await saveState(state);
  return run;
}

export async function lastRun() {
  const state = await loadState();
  return state.runs?.[0] || null;
}
