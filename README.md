# No-Sleep Scout

A personal agent that lives on a Fly.io Sprite and never lets an opportunity sleep.

It watches a personal profile (projects, skills, hard gates), searches live
openings through the **Tavily Sprites connector** (the key stays off the
Sprite — calls go through the Fly gateway), gate-checks every find with
deterministic code, dedupes against everything it has already seen on the
Sprite's persistent disk, and writes an evidence brief per survivor — filed
to **Box** through the Box connector when connected, kept on the Sprite
otherwise. Scrapped lanes stay visible with the exact reason; nothing is
dressed up as a win.

Built during Fly.io Hack-mas (26 Dec 2026 – 1 Jan 2027) by Ethuram /
Townsville, the builder behind Fluid wallet, Lille and TALA. No-Sleep Scout
is Lille's cloud sibling: same thesis, built fresh in-window.

## Run it on a Sprite

1. Create a Sprite whose name starts with `no-sleep-` (the connector access
   prefix), on the Free plan.
2. In the Fly dashboard: **Sandboxes → Connectors → Add connector** →
   **Tavily MCP** (OAuth), Sprite access name prefix `no-sleep-`.
   Optionally add the **Box** connector the same way.
3. On the Sprite: `node src/server.mjs` (Node ≥ 20, zero dependencies),
   or one run from the shell: `npm run scout`.
4. Open the Sprite URL, press **Run the scout**.

Connector discovery is automatic inside the Sprite
(`sprite-env connectors find …`); `TAVILY_GATEWAY_URL`, `TAVILY_MCP_URL`
and `BOX_GATEWAY_URL` override it. If no connector is connected, the agent
says so plainly instead of faking results.

## Gates (plain code decides, never a model)

- Already closed, or a parsed deadline in the past → **SCRAP**
- Entry/application fee → **SCRAP**
- Passport, live-camera or up-front KYC demand → **SCRAP**
- Team required, no solo entry → **SCRAP**
- Prize/deadline/relevance not stated in the source → **CHECK** (verify on the page)
- Otherwise → **PASS**, ranked by prize, relevance and deadline pressure

## Licence

AGPL-3.0-or-later. See `LICENSE`.
