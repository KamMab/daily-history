import { addSubscriber } from "@/lib/mail";
import { rateLimit } from "@/lib/cache";

export const runtime = "nodejs";

const VALID = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CADENCES = ["daily", "weekly", "monthly"];

export async function POST(request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!rateLimit(ip, 5, 60 * 60 * 1000)) {
    return Response.json({ error: "Too many signups from here." }, { status: 429 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Bad request." }, { status: 400 });
  }

  const email = String(body.email || "").trim().toLowerCase();
  const cadence = CADENCES.includes(body.cadence) ? body.cadence : "daily";

  if (!VALID.test(email) || email.length > 254) {
    return Response.json({ error: "That address doesn't look right." }, { status: 400 });
  }

  const record = {
    email,
    cadence,
    at: new Date().toISOString(),
    class: body.class && typeof body.class === "object" ? body.class : null,
  };

  try {
    await addSubscriber(record);
  } catch (err) {
    console.error("subscribe failed", err);
    // Don't lose the signup silently — logs are better than nothing while
    // you're still setting the mail stack up.
    console.info("UNSTORED SIGNUP:", JSON.stringify(record));
    return Response.json({ error: "Couldn't save that." }, { status: 500 });
  }

  return Response.json({ ok: true });
}
