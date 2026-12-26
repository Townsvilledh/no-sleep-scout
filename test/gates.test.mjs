import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate, extractPrizeUSD, parseDeadline } from "../src/gates.mjs";

const profile = { name: "Test", projects: ["Fluid wallet"], skills: ["AI agent", "web app"],
  gates: { soloOnly: true, noEntryFee: true, noPassportOrCamera: true } };
const now = new Date("2026-12-26T12:00:00Z");

test("clean live hackathon passes", () => {
  const g = evaluate({ title: "AI Agent Hackathon", url: "https://x.dev", content: "Build an AI agent web app. Prize pool $25,000. Deadline January 20, 2027. Solo developers welcome." }, profile, now);
  assert.equal(g.verdict, "PASS"); assert.equal(g.prizeUSD, 25000);
});
test("entry fee scraps", () => {
  const g = evaluate({ title: "Contest", url: "https://x.dev", content: "$500 prize. $25 entry fee. Deadline January 20, 2027." }, profile, now);
  assert.equal(g.verdict, "SCRAP"); assert.match(g.reasons.join(), /fee/);
});
test("passport demand scraps", () => {
  const g = evaluate({ title: "Grant", url: "https://x.dev", content: "$1,000 grant, passport required, deadline January 20, 2027" }, profile, now);
  assert.equal(g.verdict, "SCRAP");
});
test("past deadline scraps, unstated deadline only checks", () => {
  assert.equal(evaluate({ title: "Old", url: "u", content: "$1,000 prize, deadline December 1, 2026" }, profile, now).verdict, "SCRAP");
  assert.equal(evaluate({ title: "Vague AI agent prize", url: "u", content: "$1,000 for an AI agent" }, profile, now).verdict, "CHECK");
});
test("prize and deadline parsing", () => {
  assert.equal(extractPrizeUSD("win $2.5k or $10,000"), 10000);
  assert.equal(parseDeadline("submissions close 9 January 2027").toISOString().slice(0, 10), "2027-01-09");
});
