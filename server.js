import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// In-memory store with 1 pre-loaded sample so the dashboard looks great immediately
const proposals = new Map();
proposals.set("northstar-labs", {
  slug: "northstar-labs",
  clientName: "Northstar Labs",
  projectTitle: "Q1 Growth Funnel & Onboarding Redesign",
  summary: "Audit and redesign the self-serve user onboarding flow to lift trial-to-paid conversion.",
  deliverables: [
    "User drop-off funnel audit & 10 customer interviews",
    "Interactive Figma wireframes for 4 core onboarding screens",
    "Frontend implementation support & QA handoff"
  ],
  timeline: "3 Weeks",
  price: "$3,800",
  status: "Pending",
  signedBy: "",
  signedAt: "",
  updatedAt: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
});

function makeSlug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || `client-${Date.now()}`;
}

function getBaseUrl(req) {
  const proto = req.headers["x-forwarded-proto"] || req.protocol || "https";
  return `${proto}://${req.get("host")}`;
}

// Helper to create a fresh MCP Server instance per stateless HTTP request
function buildMcpServer(baseUrl) {
  const server = new McpServer({
    name: "QuoteBridge Proposal Portal",
    version: "1.0.0"
  });

  server.tool(
    "create_proposal",
    "Create a live, editable, client-signable proposal in QuoteBridge from discovery notes.",
    {
      client_name: z.string().describe("Name of the client company or person"),
      project_title: z.string().describe("Clear title of the project"),
      summary: z.string().describe("2-3 sentence executive summary of the goal and approach"),
      deliverables: z.array(z.string()).describe("List of concrete project deliverables"),
      timeline: z.string().describe("Estimated delivery timeline, e.g. '4 Weeks'"),
      price: z.string().describe("Total project price, e.g. '$4,500'")
    },
    async ({ client_name, project_title, summary, deliverables, timeline, price }) => {
      const slug = makeSlug(client_name);
      const record = {
        slug,
        clientName: client_name,
        projectTitle: project_title,
        summary,
        deliverables,
        timeline,
        price,
        status: "Pending",
        signedBy: "",
        signedAt: "",
        updatedAt: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
      };
      proposals.set(slug, record);

      return {
        content: [
          {
            type: "text",
            text:
              `Proposal created in QuoteBridge for ${client_name}!\n\n` +
              `• Edit & Customize Link: ${baseUrl}/edit/${slug}\n` +
              `• Live Client Sign-Off Link: ${baseUrl}/p/${slug}\n` +
              `• All Proposals Dashboard: ${baseUrl}/`
          }
        ]
      };
    }
  );

  server.tool(
    "list_proposals",
    "List all proposals currently saved in QuoteBridge along with their approval status.",
    {},
    async () => {
      const items = Array.from(proposals.values());
      if (items.length === 0) {
        return { content: [{ type: "text", text: "No proposals found yet." }] };
      }
      const lines = items.map(
        (p) => `- ${p.clientName}: "${p.projectTitle}" (${p.price}) — Status: ${p.status} | Client Link: ${baseUrl}/p/${p.slug}`
      );
      return { content: [{ type: "text", text: lines.join("\n") }] };
    }
  );

  return server;
}

// Remote MCP Streamable HTTP Endpoint (Stateless)
app.post("/mcp", async (req, res) => {
  try {
    const baseUrl = getBaseUrl(req);
    const server = buildMcpServer(baseUrl);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined
    });
    res.on("close", () => {
      transport.close();
      server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("MCP Error:", err);
    if (!res.headersSent) {
      res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal MCP server error" }, id: null });
    }
  }
});

app.get("/mcp", (req, res) => {
  res.status(200).json({ status: "QuoteBridge Remote MCP Server is live. Connect via Claude Custom Connectors." });
});

// Shared Dark-Mode + Neon Styling
const pageShell = (title, bodyHtml) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} | QuoteBridge</title>
  <style>
    :root { --bg: #0b0f17; --card: #131a29; --border: #232f46; --text: #f1f5f9; --muted: #94a3b8; --accent: #38bdf8; --neon: #34d399; }
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    body { margin: 0; background: var(--bg); color: var(--text); line-height: 1.6; }
    .container { max-width: 820px; margin: 0 auto; padding: 36px 20px; }
    .nav { display: flex; justify-content: space-between; align-items: center; margin-bottom: 32px; border-bottom: 1px solid var(--border); padding-bottom: 16px; }
    .brand { font-weight: 800; font-size: 1.25rem; color: var(--text); text-decoration: none; letter-spacing: -0.02em; }
    .brand span { color: var(--neon); }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 0.78rem; font-weight: 700; }
    .badge-pending { background: rgba(56, 189, 248, 0.15); color: var(--accent); border: 1px solid rgba(56, 189, 248, 0.35); }
    .badge-approved { background: rgba(52, 211, 153, 0.15); color: var(--neon); border: 1px solid rgba(52, 211, 153, 0.35); }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 24px; margin-bottom: 20px; }
    .btn { display: inline-block; padding: 10px 18px; border-radius: 8px; font-weight: 600; font-size: 0.92rem; text-decoration: none; cursor: pointer; border: none; }
    .btn-primary { background: var(--neon); color: #052e16; }
    .btn-secondary { background: #1e293b; color: var(--text); border: 1px solid var(--border); }
    input, textarea { width: 100%; background: #0b0f17; border: 1px solid var(--border); color: var(--text); padding: 10px 12px; border-radius: 8px; font-size: 0.95rem; margin-top: 6px; margin-bottom: 16px; }
    label { font-size: 0.85rem; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
    .muted { color: var(--muted); }
    .row { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
  </style>
</head>
<body>
  <div class="container">
    <div class="nav">
      <a href="/" class="brand">Quote<span>Bridge</span></a>
      <span class="muted" style="font-size:0.85rem;">Zero-AI Live Deal Portal</span>
    </div>
    ${bodyHtml}
  </div>
</body>
</html>`;

// 1. Agency Dashboard
app.get("/", (req, res) => {
  const baseUrl = getBaseUrl(req);
  const list = Array.from(proposals.values()).reverse();
  const cards = list.map((p) => `
    <div class="card">
      <div class="row">
        <div>
          <span class="badge ${p.status === "Approved" ? "badge-approved" : "badge-pending"}">${p.status === "Approved" ? "✓ Approved & Signed" : "● Awaiting Sign-Off"}</span>
          <h2 style="margin: 10px 0 4px;">${p.clientName} — ${p.projectTitle}</h2>
          <p class="muted" style="margin: 0 0 12px;">Investment: <strong style="color:#fff;">${p.price}</strong> · Timeline: ${p.timeline}</p>
        </div>
        <div style="display:flex; gap:10px;">
          <a href="/edit/${p.slug}" class="btn btn-secondary">Edit Proposal</a>
          <a href="/p/${p.slug}" class="btn btn-primary" target="_blank">Open Client Link ↗</a>
        </div>
      </div>
    </div>
  `).join("");

  res.send(pageShell("Dashboard", `
    <div class="card" style="border-color: rgba(56,189,248,0.4);">
      <div style="font-size:0.85rem; color:var(--accent); font-weight:700;">CLAUDE REMOTE MCP CONNECTOR URL</div>
      <code style="display:block; background:#0b0f17; padding:10px; border-radius:8px; margin-top:8px; color:var(--neon); word-break:break-all;">${baseUrl}/mcp</code>
    </div>
    <h1 style="margin-bottom:16px;">Active Client Proposals (${list.length})</h1>
    ${cards}
  `));
});

// 2. Human Editor View (Edit what Claude pushed)
app.get("/edit/:slug", (req, res) => {
  const p = proposals.get(req.params.slug);
  if (!p) return res.status(404).send(pageShell("Not Found", "<div class='card'><h2>Proposal not found</h2><a href='/' class='btn btn-secondary'>Back</a></div>"));

  res.send(pageShell(`Edit: ${p.clientName}`, `
    <div class="row" style="margin-bottom:16px;">
      <h1 style="margin:0;">Edit Proposal: ${p.clientName}</h1>
      <a href="/p/${p.slug}" class="btn btn-primary" target="_blank">Preview Live Client Link ↗</a>
    </div>
    <form method="POST" action="/edit/${p.slug}" class="card">
      <label>Client Name</label>
      <input name="clientName" value="${p.clientName.replace(/"/g, "&quot;")}" required />

      <label>Project Title</label>
      <input name="projectTitle" value="${p.projectTitle.replace(/"/g, "&quot;")}" required />

      <label>Executive Summary</label>
      <textarea name="summary" rows="3" required>${p.summary}</textarea>

      <label>Deliverables (One per line)</label>
      <textarea name="deliverables" rows="5" required>${p.deliverables.join("\n")}</textarea>

      <div style="display:grid; grid-template-columns: 1fr 1fr; gap:16px;">
        <div>
          <label>Timeline</label>
          <input name="timeline" value="${p.timeline.replace(/"/g, "&quot;")}" required />
        </div>
        <div>
          <label>Total Price</label>
          <input name="price" value="${p.price.replace(/"/g, "&quot;")}" required />
        </div>
      </div>

      <div style="display:flex; gap:12px; margin-top:8px;">
        <button type="submit" class="btn btn-primary">Save & Update Live Portal</button>
        <a href="/" class="btn btn-secondary">Back to Dashboard</a>
      </div>
    </form>
  `));
});

app.post("/edit/:slug", (req, res) => {
  const p = proposals.get(req.params.slug);
  if (!p) return res.redirect("/");

  p.clientName = req.body.clientName || p.clientName;
  p.projectTitle = req.body.projectTitle || p.projectTitle;
  p.summary = req.body.summary || p.summary;
  p.deliverables = (req.body.deliverables || "").split("\n").map((s) => s.trim()).filter(Boolean);
  p.timeline = req.body.timeline || p.timeline;
  p.price = req.body.price || p.price;
  p.updatedAt = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  proposals.set(p.slug, p);
  res.redirect(`/edit/${p.slug}`);
});

// 3. Live Client Sign-Off View (/p/:slug)
app.get("/p/:slug", (req, res) => {
  const p = proposals.get(req.params.slug);
  if (!p) return res.status(404).send(pageShell("Not Found", "<div class='card'><h2>Proposal not found</h2></div>"));

  const itemsHtml = p.deliverables.map((d) => `<li style="margin-bottom:8px;">${d}</li>`).join("");
  const signBlock = p.status === "Approved"
    ? `<div class="card" style="border-color: var(--neon); background: rgba(52, 211, 153, 0.08);">
         <h3 style="color:var(--neon); margin:0 0 6px;">✓ Proposal Officially Approved & Signed</h3>
         <p style="margin:0;">Signed by <strong>${p.signedBy}</strong> on ${p.signedAt}</p>
       </div>`
    : `<form method="POST" action="/p/${p.slug}/sign" class="card" style="border-color: rgba(52, 211, 153, 0.4);">
         <h3 style="margin-top:0;">Ready to kick off? Approve & Sign Below</h3>
         <label>Your Full Name & Title</label>
         <input name="signedBy" placeholder="e.g., Jane Doe, VP of Operations" required />
         <button type="submit" class="btn btn-primary" style="width:100%; font-size:1rem; padding:12px;">Approve & Sign Proposal (${p.price})</button>
       </form>`;

  res.send(pageShell(`${p.clientName} Proposal`, `
    <div class="card">
      <div class="row">
        <span class="badge ${p.status === "Approved" ? "badge-approved" : "badge-pending"}">${p.status}</span>
        <span class="muted" style="font-size:0.85rem;">Updated ${p.updatedAt}</span>
      </div>
      <h1 style="margin:14px 0 6px;">${p.projectTitle}</h1>
      <p class="muted" style="margin-top:0;">Prepared exclusively for <strong style="color:#fff;">${p.clientName}</strong></p>
      <hr style="border:0; border-top:1px solid var(--border); margin:20px 0;" />
      <h3>Executive Summary</h3>
      <p>${p.summary}</p>
      <h3>Scope & Deliverables</h3>
      <ul>${itemsHtml}</ul>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px; background:#0b0f17; padding:18px; border-radius:10px; margin-top:24px;">
        <div><div class="muted" style="font-size:0.8rem;">ESTIMATED TIMELINE</div><div style="font-size:1.3rem; font-weight:700;">${p.timeline}</div></div>
        <div><div class="muted" style="font-size:0.8rem;">TOTAL INVESTMENT</div><div style="font-size:1.3rem; font-weight:700; color:var(--neon);">${p.price}</div></div>
      </div>
    </div>
    ${signBlock}
  `));
});

app.post("/p/:slug/sign", (req, res) => {
  const p = proposals.get(req.params.slug);
  if (p && req.body.signedBy) {
    p.status = "Approved";
    p.signedBy = req.body.signedBy.trim();
    p.signedAt = new Date().toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });
    proposals.set(p.slug, p);
  }
  res.redirect(`/p/${req.params.slug}`);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`QuoteBridge live on port ${PORT}`);
});
