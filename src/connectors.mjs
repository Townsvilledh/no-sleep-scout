// Sprites connector access. The credential never enters the Sprite:
// calls go through the Fly gateway, which attaches it. Discovery order:
//   1. explicit env override (TAVILY_GATEWAY_URL / TAVILY_MCP_URL / BOX_GATEWAY_URL)
//   2. `sprite-env connectors find <provider>` inside the Sprite (Sprites 2)
//   3. honest "not connected" — never a faked result.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const exec = promisify(execFile);

export async function discover(provider) {
  try {
    const { stdout } = await exec("sprite-env", ["connectors", "find", provider, "--json"], { timeout: 8000 });
    const data = JSON.parse(stdout);
    const list = data.results || data.connections || (Array.isArray(data) ? data : []);
    for (const r of list) {
      const c = r.connector || r;
      if ((r.match === "connected" || c.gateway_base_url) && c.gateway_base_url) {
        return { gateway: c.gateway_base_url.replace(/\/$/, ""), via: "sprite-env" };
      }
    }
    return { gateway: null, via: "sprite-env", detail: "connector present in catalog but not connected to this Sprite" };
  } catch (e) {
    return { gateway: null, via: null, detail: `sprite-env unavailable (${e.code || e.message})` };
  }
}

export async function tavilySearch(query, maxResults = 6) {
  // REST community connector: gateway stands in for https://api.tavily.com
  const rest = process.env.TAVILY_GATEWAY_URL || (await discover("api.tavily.com")).gateway || (await discover("tavily")).gateway;
  if (rest && !rest.endsWith("/mcp")) {
    const res = await fetch(`${rest.replace(/\/$/, "")}/search`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query, max_results: maxResults, search_depth: "basic" }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error(`Tavily gateway search failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    return { source: "tavily-rest-connector", results: data.results || [] };
  }
  // Tavily MCP (OAuth) connector: Streamable HTTP MCP, no auth header —
  // the gateway identifies this Sprite and authenticates upstream.
  const mcp = process.env.TAVILY_MCP_URL || (rest && rest.endsWith("/mcp") ? rest : null);
  if (mcp) return { source: "tavily-mcp-connector", results: await mcpSearch(mcp, query, maxResults) };
  return { source: null, results: [], detail: "Tavily connector not connected to this Sprite yet" };
}

async function mcpCall(url, method, params, id) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`Tavily MCP ${method} failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  const text = await res.text();
  // Streamable HTTP may answer as SSE frames or plain JSON.
  const jsonText = text.includes("data:") ? text.split("\n").filter((l) => l.startsWith("data:")).pop().slice(5).trim() : text;
  const msg = JSON.parse(jsonText);
  if (msg.error) throw new Error(`Tavily MCP error: ${JSON.stringify(msg.error).slice(0, 200)}`);
  return msg.result;
}

async function mcpSearch(url, query, maxResults) {
  await mcpCall(url, "initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "no-sleep-scout", version: "0.1.0" } }, 1);
  const result = await mcpCall(url, "tools/call", { name: "tavily_search", arguments: { query, max_results: maxResults } }, 2);
  const text = (result?.content || []).map((c) => c.text || "").join("\n");
  try {
    const parsed = JSON.parse(text);
    return parsed.results || parsed || [];
  } catch {
    return text ? [{ title: query, url: "", content: text.slice(0, 2000) }] : [];
  }
}

// Box leg: file the brief through the Box connector gateway when connected.
// Best-effort and honest — a failure is reported, never dressed as success.
export async function boxFileBrief(filename, markdown) {
  const gateway = process.env.BOX_GATEWAY_URL || (await discover("box")).gateway;
  if (!gateway) return { filed: false, detail: "Box connector not connected — brief kept on the Sprite" };
  try {
    const form = new FormData();
    form.append("attributes", JSON.stringify({ name: filename, parent: { id: "0" } }));
    form.append("file", new Blob([markdown], { type: "text/markdown" }), filename);
    const res = await fetch(`${gateway.replace(/\/$/, "")}/2.0/files/content`, {
      method: "POST", body: form, signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) return { filed: false, detail: `Box gateway upload HTTP ${res.status}: ${(await res.text()).slice(0, 160)}` };
    const data = await res.json().catch(() => ({}));
    return { filed: true, detail: `Filed to Box as ${data.entries?.[0]?.name || filename} (id ${data.entries?.[0]?.id || "?"})` };
  } catch (e) {
    return { filed: false, detail: `Box upload failed: ${e.message}` };
  }
}
