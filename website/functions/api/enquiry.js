// POST /api/enquiry: the website's enquiry form (Cloudflare Pages Function).
// Checks the form and Turnstile, then at the same time: emails the team, adds a card to Notion, and sends the visitor an auto-reply.
// Setup and environment variables: see website/README.md → "Enquiry form".
import settings from "../../src/_data/settings.json" with { type: "json" };

const LIMITS = { name: 100, email: 200, project: 100, budget: 100, message: 5000 };
const json = (body, status = 200) => Response.json(body, { status });

export async function onRequestPost({ request, env }) {
  let form;
  try { form = await request.formData(); } catch { return json({ ok: false, error: "Invalid form." }, 400); }

  if (form.get("_gotcha")) return json({ ok: true }); // honeypot filled: a bot, pretend it worked and store nothing

  const f = {};
  for (const [key, max] of Object.entries(LIMITS)) {
    const v = String(form.get(key) ?? "").trim();
    if (v.length > max) return json({ ok: false, error: `The ${key} is too long.` }, 400);
    f[key] = key === "message" ? v : v.replace(/\s+/g, " "); // one-line fields: no line breaks into email subjects
  }
  if (!f.name || !f.message || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return json({ ok: false, error: "Please fill in your name, a valid email and a message." }, 400);

  if (!env.TURNSTILE_SECRET) { console.error("enquiry: TURNSTILE_SECRET is not set"); return json({ ok: false, error: "The form isn't set up yet." }, 500); }
  const check = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: String(form.get("cf-turnstile-response") ?? ""), remoteip: request.headers.get("CF-Connecting-IP") ?? "" }),
  }).then((r) => r.json()).catch(() => ({ success: false }));
  if (!check.success) return json({ ok: false, error: "The spam check failed. Please try again." }, 403);

  let page = ""; // which page it was sent from; only a plain web address, since it becomes a clickable link in Notion
  try { const u = new URL(request.headers.get("Referer")); if (/^https?:$/.test(u.protocol)) page = u.href.slice(0, 500); } catch {}
  const team = env.TEAM_EMAIL || settings.email;
  const summary = [`Name: ${f.name}`, `Email: ${f.email}`, `Project type: ${f.project || "-"}`, `Budget: ${f.budget || "-"}`, `Sent from: ${page || "-"}`, "", f.message].join("\n");

  // Each step only runs once its keys are set, so the form can go live with email alone and add Notion later.
  const email = env.RESEND_API_KEY && env.FROM_EMAIL;
  const notion = env.NOTION_TOKEN && env.NOTION_DB_ID;
  const [teamMail, notionCard, autoReply] = await Promise.allSettled([
    email ? send(env, { to: team, reply_to: f.email, subject: `New enquiry: ${f.name}${f.project ? ` (${f.project})` : ""}`, text: `${summary}\n\nReply to this email to answer ${f.name} directly.` }) : skip(),
    notion ? addToNotion(env, f, page) : skip(),
    email ? send(env, { to: f.email, reply_to: team, subject: `Thanks for getting in touch with ${settings.name}`, text: autoReplyText() }) : skip(), // fixed text only: the address is unverified, so nothing the visitor typed goes in it
  ]);
  for (const [label, r] of [["team email", teamMail], ["notion", notionCard], ["auto-reply", autoReply]]) {
    if (r.status === "rejected" && r.reason !== SKIPPED) console.error(`enquiry: ${label} failed:`, r.reason?.message ?? r.reason);
  }

  // A lead counts as received once it reached the team inbox or Notion; the auto-reply is a courtesy.
  if (teamMail.status === "fulfilled" || notionCard.status === "fulfilled") return json({ ok: true });
  return json({ ok: false, error: "Something went wrong on our side." }, 502);
}

const SKIPPED = Symbol("skipped");
const skip = () => Promise.reject(SKIPPED);

async function send(env, msg) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.FROM_EMAIL, ...msg, to: [msg.to] }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`); // short: enough to see what broke without copying whole enquiries into the logs
}

async function addToNotion(env, f, page) {
  const text = (s) => ({ rich_text: s.match(/[\s\S]{1,2000}/g)?.map((c) => ({ text: { content: c } })) ?? [] }); // Notion caps each text piece at 2000 characters
  const properties = {
    Name: { title: [{ text: { content: f.name } }] },
    Email: { email: f.email },
    Message: text(f.message),
    Status: { status: { name: "New" } },
  };
  if (f.project) properties["Project type"] = { select: { name: f.project.replaceAll(",", "") } }; // select options can't contain commas
  if (f.budget) properties.Budget = { select: { name: f.budget.replaceAll(",", "") } };
  if (page) properties.Page = { url: page };
  const r = await fetch("https://api.notion.com/v1/pages", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.NOTION_TOKEN}`, "Notion-Version": "2022-06-28", "Content-Type": "application/json" },
    body: JSON.stringify({ parent: { database_id: env.NOTION_DB_ID }, properties }),
  });
  if (!r.ok) throw new Error(`Notion ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

function autoReplyText() {
  return `Hi there,

Thanks for your enquiry. Your brief has reached the ${settings.name} team, and we reply within two working days.

If you'd rather talk it through sooner, book a discovery call here:
${settings.calendly}

Replying to this email reaches us directly.

${settings.name}
${settings.url}`;
}
