// Run with: npm test. Calls the enquiry function with a fake fetch, so nothing is sent anywhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { onRequestPost } from "./enquiry.js";

const ENV = { TURNSTILE_SECRET: "s", RESEND_API_KEY: "r", FROM_EMAIL: "Ascent Films <hello@send.example>", NOTION_TOKEN: "n", NOTION_DB_ID: "db" };
const FIELDS = { name: "Sam Lee", email: "sam@brand.com", project: "Brand film", budget: "$5k – $15k", message: "We need a launch film.", "cf-turnstile-response": "tok" };

// fail: hostnames whose calls should fail; turnstile: what siteverify answers
async function run({ fields = FIELDS, env = ENV, fail = [], turnstile = true, referer = "https://ascent.film/about/" } = {}) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const host = new URL(url).hostname;
    calls.push({ host, body: init.body });
    if (host === "challenges.cloudflare.com") return Response.json({ success: turnstile });
    return fail.includes(host) ? new Response("down", { status: 500 }) : Response.json({ id: "x" });
  };
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  const request = new Request("https://ascent.film/api/enquiry", { method: "POST", body, headers: { Referer: referer } });
  const orig = console.error; console.error = () => {}; // failures are logged on purpose; keep test output clean
  const res = await onRequestPost({ request, env }).finally(() => (console.error = orig));
  return { status: res.status, data: await res.json(), calls };
}
const sent = (calls, host) => calls.filter((c) => c.host === host).map((c) => JSON.parse(c.body));

test("happy path: team email, Notion card and auto-reply", async () => {
  const { status, data, calls } = await run();
  assert.equal(status, 200); assert.equal(data.ok, true);
  const [team, reply] = sent(calls, "api.resend.com");
  assert.deepEqual(team.to, ["connect@ascent.film"]); assert.equal(team.reply_to, "sam@brand.com"); assert.match(team.subject, /Sam Lee \(Brand film\)/);
  assert.deepEqual(reply.to, ["sam@brand.com"]); assert.match(reply.text, /calendly/);
  const [card] = sent(calls, "api.notion.com");
  assert.equal(card.parent.database_id, "db"); assert.equal(card.properties.Status.status.name, "New"); assert.equal(card.properties.Page.url, "https://ascent.film/about/");
});

test("honeypot: pretends success, sends nothing", async () => {
  const { data, calls } = await run({ fields: { ...FIELDS, _gotcha: "spam" } });
  assert.equal(data.ok, true); assert.equal(calls.length, 0);
});

test("bad input is rejected before any call", async () => {
  for (const fields of [{ ...FIELDS, email: "nope" }, { ...FIELDS, message: "" }, { ...FIELDS, message: "x".repeat(5001) }]) {
    const { status, calls } = await run({ fields });
    assert.equal(status, 400); assert.equal(calls.length, 0);
  }
});

test("line breaks can't reach the email subject", async () => {
  const { calls } = await run({ fields: { ...FIELDS, name: "Sam\r\nBcc: x@y.z" } });
  assert.doesNotMatch(sent(calls, "api.resend.com")[0].subject, /[\r\n]/);
});

test("auto-reply never repeats what the visitor typed (the address is unverified)", async () => {
  const { calls } = await run({ fields: { ...FIELDS, name: "Visit evil.example", message: "Click evil.example/login" } });
  const reply = sent(calls, "api.resend.com")[1];
  assert.doesNotMatch(reply.subject + reply.text, /evil/);
});

test("failed or missing spam check stops it", async () => {
  assert.equal((await run({ turnstile: false })).status, 403);
  const { status, calls } = await run({ env: { ...ENV, TURNSTILE_SECRET: "" } });
  assert.equal(status, 500); assert.equal(calls.length, 0);
});

test("one channel down still counts; both down is an error", async () => {
  assert.equal((await run({ fail: ["api.notion.com"] })).status, 200);
  assert.equal((await run({ fail: ["api.resend.com"] })).status, 200);
  assert.equal((await run({ fail: ["api.resend.com", "api.notion.com"] })).status, 502);
});

test("email-only setup works without Notion keys; long messages split for Notion", async () => {
  assert.equal((await run({ env: { ...ENV, NOTION_TOKEN: "" } })).status, 200);
  const { calls } = await run({ fields: { ...FIELDS, message: "x".repeat(4500) } });
  assert.equal(sent(calls, "api.notion.com")[0].properties.Message.rich_text.length, 3);
});

test("only web addresses are stored as the page link", async () => {
  const { calls } = await run({ referer: "javascript:alert(1)" });
  assert.equal(sent(calls, "api.notion.com")[0].properties.Page, undefined);
});
