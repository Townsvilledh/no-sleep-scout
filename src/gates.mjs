// Deterministic gate engine. Plain code decides PASS / SCRAP / CHECK —
// a model may summarise, it never overrules a gate.

const FEE = [/\bentry fee\b/i, /\bregistration fee\b/i, /\bpay (a|to enter|to apply)\b/i, /\$\s?\d+\s*(entry|registration|application) fee/i, /\bpaid entry\b/i];
const IDENTITY = [/\bpassport required\b/i, /\bgovernment[- ]issued (photo )?id required\b/i, /\blive (video|selfie|camera) (verification|check|interview)\b/i, /\bfacial (recognition|verification)\b/i, /\bmust (complete|pass) kyc\b/i];
const TEAM = [/\bteams? of (at least|minimum) [2-9]\b/i, /\bno solo\b/i, /\bsolo (entries|participants|hackers) (are )?not (allowed|permitted|eligible)\b/i, /\bteam required\b/i];
const CLOSED = [/\bsubmissions? (are )?closed\b/i, /\bapplications? (are )?closed\b/i, /\bdeadline (has )?passed\b/i, /\bregistration closed\b/i];
const PRIZE = /\$\s?([\d,]+(?:\.\d+)?)\s*(k|m|million|thousand)?\b/gi;

export function extractPrizeUSD(text) {
  let best = null;
  for (const m of String(text).matchAll(PRIZE)) {
    let v = parseFloat(m[1].replace(/,/g, ""));
    const unit = (m[2] || "").toLowerCase();
    if (unit === "k" || unit === "thousand") v *= 1_000;
    if (unit === "m" || unit === "million") v *= 1_000_000;
    if (v >= 10 && v <= 5_000_000 && (best === null || v > best)) best = v;
  }
  return best;
}

export function evaluate(find, profile, now = new Date()) {
  const text = `${find.title || ""}\n${find.content || ""}\n${find.url || ""}`;
  const reasons = [];
  const checks = [];
  const hit = (patterns) => patterns.some((p) => p.test(text));

  if (hit(CLOSED)) reasons.push("Already closed");
  if (profile.gates.noEntryFee && hit(FEE)) reasons.push("Charges an entry/application fee");
  if (profile.gates.noPassportOrCamera && hit(IDENTITY)) reasons.push("Demands passport, live camera or KYC up front");
  if (profile.gates.soloOnly && hit(TEAM)) reasons.push("Team required — no solo entry");

  // Deadline: only scrap on a date we can actually parse and that is past.
  const deadline = parseDeadline(text);
  if (deadline && deadline < now) reasons.push(`Deadline passed (${deadline.toISOString().slice(0, 10)})`);
  if (!deadline) checks.push("Deadline not stated in the source text — verify on the page");

  const prize = extractPrizeUSD(text);
  if (prize === null) checks.push("Prize not stated in the source text — verify on the page");

  const relevance = relevanceScore(text, profile);
  if (relevance === 0) checks.push("No profile keyword matched — relevance unproven");

  const verdict = reasons.length ? "SCRAP" : checks.length ? "CHECK" : "PASS";
  // Rank: survivors first, then prize, then relevance, then soonest deadline.
  const score =
    (verdict === "PASS" ? 1000 : verdict === "CHECK" ? 500 : 0) +
    Math.min(400, prize ? Math.log10(prize) * 80 : 0) +
    relevance * 25 -
    (deadline ? Math.max(0, 60 - (deadline - now) / 86400000) : 0);

  return { verdict, reasons, checks, prizeUSD: prize, deadline: deadline?.toISOString() ?? null, relevance, score: Math.round(score) };
}

export function relevanceScore(text, profile) {
  const hay = text.toLowerCase();
  const terms = [...(profile.skills || []), ...(profile.projects || [])]
    .flatMap((s) => s.toLowerCase().split(/[^a-z0-9]+/))
    .filter((w) => w.length > 3);
  return [...new Set(terms)].filter((w) => hay.includes(w)).length;
}

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
export function parseDeadline(text) {
  const m = String(text).match(
    /(?:deadline|closes?|closing|submit(?:s|ted)? by|apply by|ends?)[^.\n]{0,40}?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})/i
  ) || String(text).match(
    /(?:deadline|closes?|closing|submit(?:s|ted)? by|apply by|ends?)[^.\n]{0,40}?(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(20\d{2})/i
  );
  if (!m) return null;
  let month, day, year;
  if (/^\d+$/.test(m[1])) { day = +m[1]; month = MONTHS[m[2].slice(0, 3).toLowerCase()]; year = +m[3]; }
  else { month = MONTHS[m[1].slice(0, 3).toLowerCase()]; day = +m[2]; year = +m[3]; }
  const d = new Date(Date.UTC(year, month, day, 23, 59, 59));
  return Number.isNaN(d) ? null : d;
}
