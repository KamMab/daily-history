/**
 * Email plumbing.
 *
 * Two moving parts: somewhere to keep addresses, and something to send with.
 * This uses Upstash Redis for the list and Resend for delivery, because both
 * have free tiers and simple REST APIs.
 *
 * NOTE: third-party APIs change. Check https://resend.com/docs before you
 * trust the request shape below, and swap in Buttondown or ConvertKit if you
 * prefer — only the two functions in this file would change.
 */

const URL = process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;

async function redis(command) {
  if (!URL || !TOKEN) throw new Error("no subscriber store configured");
  const res = await fetch(URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`redis ${res.status}`);
  return res.json();
}

/** One Redis hash per cadence: field = email, value = JSON of their settings. */
export async function addSubscriber(record) {
  await redis(["HSET", `dh:subs:${record.cadence}`, record.email, JSON.stringify(record)]);
  // Drop them from the other cadences so changing frequency doesn't double-send.
  for (const c of ["daily", "weekly", "monthly"]) {
    if (c !== record.cadence) await redis(["HDEL", `dh:subs:${c}`, record.email]);
  }
}

export async function listSubscribers(cadence) {
  const { result } = await redis(["HGETALL", `dh:subs:${cadence}`]);
  const out = [];
  for (let i = 0; i < (result || []).length; i += 2) {
    try {
      out.push(JSON.parse(result[i + 1]));
    } catch {
      /* skip anything malformed */
    }
  }
  return out;
}

export async function sendLetter({ to, subject, html }) {
  if (!process.env.RESEND_API_KEY) throw new Error("no mail provider configured");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.MAIL_FROM || "Daily History <hello@yourdomain.com>",
      to,
      subject,
      html,
    }),
  });
  if (!res.ok) throw new Error(`resend ${res.status}: ${await res.text()}`);
  return res.json();
}
