import { ANY_SUBJECT, yearLabel } from "@/lib/prompt";
import { onThisDay, spread } from "@/lib/wikipedia";
import { cacheGet, cacheSet, rateLimit } from "@/lib/cache";

export const runtime = "nodejs";
export const maxDuration = 60;

const CACHE_VERSION = "v3";
const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const slug = (s) =>
  String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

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

async function askClaude(prompt, maxTokens) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: maxTokens,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) {
    console.error("anthropic error", res.status, (await res.text()).slice(0, 400));
    throw new Error(`anthropic ${res.status}`);
  }
  const data = await res.json();
  return extractJson((data.content || []).map((b) => (b.type === "text" ? b.text : "")).join(""));
}

/** Was there a notable event on that exact day of that exact year? */
async function exactEvent(month, day, year) {
  const full = `${MONTHS[month]} ${day}, ${yearLabel(year)}`;
  const parsed = await askClaude(
    `Was there a widely reported, well-documented event on ${full} — that exact day of that exact year?\n\n` +
      `Reply with ONLY a JSON object, starting with { and ending with }:\n` +
      `{"exact": {"year": ${year}, "headline": "...", "detail": "...", "tag": "..."}}\n` +
      `or {"exact": null} if nothing well-documented happened that day or you are not confident. ` +
      `Never invent or approximate one.\n` +
      `headline: under 80 characters. detail: one or two sentences, under 240 characters. ` +
      `tag: one of world, science, culture, sport, crime, space.`,
    400
  );
  const e = parsed?.exact;
  return e && e.headline && Number(e.year) === year ? { ...e, year } : null;
}

/** Narrow a Wikipedia list to a class, and add a discussion question to each. */
async function forClass(events, month, day, year, teacher) {
  const course = teacher.subject === ANY_SUBJECT ? "history" : teacher.subject;
  const place = teacher.region === "Anywhere" ? "anywhere in the world" : teacher.region;
  const grade = teacher.grade.toLowerCase();

  const parsed = await askClaude(
    `A ${grade} teacher runs a ${course} class covering ${yearLabel(teacher.from)} to ` +
      `${yearLabel(teacher.to)}, focused on ${place}.\n\n` +
      `Below are real events that happened on ${MONTHS[month]} ${day}, taken from Wikipedia. ` +
      `Choose the ones that genuinely suit that class — up to 6, best first.\n\n` +
      `${JSON.stringify(events.map((e) => ({ year: e.year, headline: e.headline })))}\n\n` +
      `Reply with ONLY a JSON object, starting with { and ending with }:\n` +
      `{"picks": [{"year": <year exactly as given>, "detail": "...", "prompt": "..."}]}\n` +
      `detail: one or two sentences about that event, written at a ${grade} reading level, under 240 characters.\n` +
      `prompt: one discussion question a ${grade} student could answer, under 120 characters.\n` +
      `Only use years from the list. If none suit the class, return {"picks": []}.`,
    1600
  );

  const byYear = new Map(events.map((e) => [e.year, e]));
  return (parsed?.picks || [])
    .map((p) => {
      const base = byYear.get(Number(p.year));
      if (!base) return null;
      return { ...base, detail: p.detail || base.detail, prompt: p.prompt || null };
    })
    .filter(Boolean);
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

  const hasKey = Boolean(process.env.ANTHROPIC_API_KEY);
  if (!hasKey) console.error("ANTHROPIC_API_KEY is not set");

  // Wikipedia and the exact-date lookup run together — the list doesn't wait
  // on the model, and a failure on either side still leaves a usable page.
  const [wikiRes, exactRes] = await Promise.allSettled([
    onThisDay(month, day, year),
    hasKey ? exactEvent(month, day, year) : Promise.resolve(null),
  ]);

  const all = wikiRes.status === "fulfilled" ? wikiRes.value : [];
  const exact = exactRes.status === "fulfilled" ? exactRes.value : null;
  if (exactRes.status === "rejected") console.warn("exact lookup failed:", exactRes.reason?.message);

  let history = [];
  let widened = false;

  if (all.length) {
    if (teacher && hasKey) {
      const inRange = all.filter((e) => e.year >= teacher.from && e.year <= teacher.to);
      try {
        history = await forClass(inRange.length ? inRange : all, month, day, year, teacher);
        widened = Boolean(history.length) && !inRange.length;
      } catch (err) {
        console.warn("class filter failed, using the unfiltered list:", err.message);
        history = spread(inRange.length ? inRange : all, 6);
        widened = !inRange.length;
      }
      // Nothing fit the class — show the wider day rather than a dead end.
      if (!history.length) {
        history = spread(all, 6);
        widened = true;
      }
    } else {
      history = spread(all, 6);
    }
  }

  // Don't repeat the exact event inside the list below it.
  if (exact) history = history.filter((e) => e.year !== exact.year);

  const payload = { exact, history, widened, source: all.length ? "wikipedia" : null };

  if (exact || history.length) await cacheSet(key, payload);

  return Response.json(payload, {
    headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" },
  });
}
