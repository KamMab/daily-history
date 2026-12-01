import { listSubscribers, sendLetter } from "@/lib/mail";
import { yearLabel } from "@/lib/prompt";

export const runtime = "nodejs";
export const maxDuration = 60;

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/**
 * Called by Vercel Cron (see vercel.json). Protected by CRON_SECRET so the
 * open internet can't trigger a send.
 *
 * /api/cron/send?cadence=daily
 */
export async function GET(request) {
  const url = new URL(request.url);
  const secret = request.headers.get("authorization");
  if (process.env.CRON_SECRET && secret !== `Bearer ${process.env.CRON_SECRET}`) {
    return Response.json({ error: "Not allowed." }, { status: 401 });
  }

  const cadence = url.searchParams.get("cadence") || "daily";
  const origin = process.env.SITE_URL || url.origin;
  const now = new Date();

  let subscribers;
  try {
    subscribers = await listSubscribers(cadence);
  } catch (err) {
    console.error("could not read subscribers", err);
    return Response.json({ error: "No subscriber store." }, { status: 500 });
  }

  let sent = 0;
  for (const sub of subscribers) {
    try {
      const q = new URLSearchParams({
        m: String(now.getMonth()),
        d: String(now.getDate()),
        y: String(now.getFullYear()),
        teacher: sub.class ? "1" : "0",
      });
      if (sub.class) {
        q.set("subject", sub.class.subject);
        q.set("region", sub.class.region);
        q.set("from", String(sub.class.from));
        q.set("to", String(sub.class.to));
        q.set("grade", sub.class.grade);
      }

      const res = await fetch(`${origin}/api/day?${q}`);
      const day = await res.json();
      const entries = [day.exact, ...(day.history || [])].filter(Boolean);
      if (!entries.length) continue;

      const label = `${MONTHS[now.getMonth()]} ${now.getDate()}`;
      const html = `
        <div style="font-family:Georgia,serif;max-width:34rem;margin:0 auto;color:#16183A">
          <p style="letter-spacing:.2em;text-transform:uppercase;font-size:11px;color:#2438B8">
            Daily History
          </p>
          <h1 style="font-size:28px;margin:.3em 0 1em">${label}</h1>
          ${entries
            .map(
              (e) => `
            <div style="margin-bottom:1.6em">
              <div style="font-size:20px;color:#2438B8">${yearLabel(e.year)}</div>
              <div style="font-weight:600;margin:.2em 0">${e.headline}</div>
              <div style="color:#6B6F8C;line-height:1.6">${e.detail}</div>
              ${e.prompt ? `<div style="border-left:2px solid #FF4A6A;padding-left:.7em;margin-top:.6em">${e.prompt}</div>` : ""}
            </div>`
            )
            .join("")}
          <p style="font-size:12px;color:#A5A9BE;border-top:1px solid #eee;padding-top:1em">
            Written by an AI model — worth checking before you repeat it.
            <a href="${origin}">Daily History</a>
          </p>
        </div>`;

      await sendLetter({
        to: sub.email,
        subject: `Daily History — ${label}`,
        html,
      });
      sent += 1;
    } catch (err) {
      console.error("send failed for a subscriber", err);
    }
  }

  return Response.json({ cadence, subscribers: subscribers.length, sent });
}
