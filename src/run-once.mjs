import { runScout } from "./scout.mjs";
const run = await runScout();
console.log(JSON.stringify({ startedAt: run.startedAt, source: run.source, errors: run.errors, total: run.total, new: run.new,
  finds: run.finds.map((f) => ({ verdict: f.verdict, score: f.score, title: f.title, url: f.url, prizeUSD: f.prizeUSD, deadline: f.deadline, reasons: f.reasons, checks: f.checks, brief: f.brief, box: f.box })) }, null, 2));
