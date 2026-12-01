import { buildPrompt, ANY_SUBJECT } from "@/lib/prompt";
import { cacheGet, cacheSet, rateLimit } from "@/lib/cache";

export const runtime = "nodejs";
export const maxDuration = 60;

const CACHE_VERSION = "v2";
const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5";

const slug = (s) =>
  String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/**
 * Models sometimes wrap JSON in prose or a code fence despite being asked not
 * to. Pull out the first balanced-looking object or array rather than letting
 * JSON.parse throw on the surrounding text.
 */
function extractJson(text) {
  const clean = text.replace(/```json/gi, "").replace(/```/g, "").trim();
  try {
    return JSON.parse(clean);
  } catch {
    /* fall through to a bracket scan */
  }
  const starts = [clean.indexOf("{"), clean.indexOf("[")].filter((i) => i !== -1);
  if (!starts.length) throw new Error("no json found");
  const start = Math.min(...starts);
  const closer = clean[start] === "{" ? "}" : "]";
  const end = clean.lastIndexOf(closer);
  if (end <= start) throw new Error("no json found");
  return JSON.parse(clean.slice(start, end + 1));
}

async function askClaude(month, day, year, teacher) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1400,
      messages: [{ role: "user", content: buildPrompt(month, day, year, teacher) }],
    }),
  });

  if (!res.ok) {
    const detail = await res.text();
    console.error("anthropic error", res.status, detail.slice(0, 500));
    throw new Error(`anthropic ${res.status}`);
  }

  const data = await res.json();
  const text = (data.content || []).map((b) => (b.type === "text" ? b.text : "")).join("");
  const parsed = extractJson(text);
  const ok = (f) => f && typeof f.year === "number" && f.headline && f.year <= year;

  if (Array.isArray(parsed)) return { exact: null, history: parsed.filter(ok) };
  return {
    exact: ok(parsed.exact) && parsed.exact.year === year ? parsed.exact : null,
    history: Array.isArray(parsed.history) ? parsed.history.filter(ok) : [],
  };
}

/** One retry — most failures here are a malformed reply, not a broken key. */
async function askWithRetry(month, day, year, teacher) {
  try {
    return await askClaude(month, day, year, teacher);
  } catch (err) {
    console.warn("first attempt failed, retrying:", err.message);
    return askClaude(month, day, year, teacher);
  }
}

export async function GET(request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!rateLimit(ip)) {
    return Response.json({ error: "Slow down a moment." }, { status: 429 });
  }

  const p = new URL(request.url).searchParams;
  const month = clamp(parseInt(p.get("m"), 10), 0, 11);
  const day = clamp(parseInt(p.get("d"), 10), 1, 31);
  const year = clamp(parseInt(p.get("y"), 10), -3000, new Date().getFullYear());

  if ([month, day, year].some(Number.isNaN)) {
    return Response.json({ error: "Bad date." }, { status: 400 });
  }

  // The client blocks future dates, but never trust the client.
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (new Date(year, month, day).getTime() > today) {
    return Response.json({ error: "That day hasn't happened yet." }, { status: 400 });
  }

  const teacherOn = p.get("teacher") === "1";
  const teacher = teacherOn
    ? {
        subject: (p.get("subject") || ANY_SUBJECT).slice(0, 80),
        region: (p.get("region") || "Anywhere").slice(0, 40),
        from: clamp(parseInt(p.get("from"), 10) || -3000, -3000, 3000),
        to: clamp(parseInt(p.get("to"), 10) || now.getFullYear(), -3000, 3000),
        grade: (p.get("grade") || "High school").slice(0, 30),
      }
    : null;

  const sig = teacher
    ? `t-${slug(teacher.subject)}-${slug(teacher.region)}-${teacher.from}-${teacher.to}-${slug(teacher.grade)}`
    : "all";
  const key = `dh:${CACHE_VERSION}:${sig}:${year}-${month + 1}-${day}`;

  const cached = await cacheGet(key);
  if (cached) {
    return Response.json(cached, {
      headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" },
    });
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("ANTHROPIC_API_KEY is not set");
    return Response.json({ error: "Server is missing its API key." }, { status: 500 });
  }

  let payload;
  try {
    payload = await askWithRetry(month, day, year, teacher);
    payload.widened = false;

    // A narrow class setup can legitimately match nothing. Rather than show a
    // dead end, drop the region and era and ask once more.
    if (teacher && !payload.exact && !payload.history.length) {
      const wide = await askWithRetry(month, day, year, { ...teacher, wide: true });
      if (wide.exact || wide.history.length) {
        payload = { ...wide, widened: true };
      }
    }
  } catch (err) {
    console.error("day route failed", err);
    return Response.json({ error: "Could not read that day." }, { status: 502 });
  }

  if (payload.exact || payload.history.length) await cacheSet(key, payload);

  return Response.json(payload, {
    headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" },
  });
}
