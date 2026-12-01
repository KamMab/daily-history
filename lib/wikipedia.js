/**
 * Wikipedia as the source of record for "what happened on this calendar day".
 *
 * Asking a model to recall events for an arbitrary date is unreliable — most
 * ordinary days come back empty because the model is (correctly) unwilling to
 * guess. Wikipedia's on-this-day feed has a real, curated list for all 366
 * days, every entry linked to an article. That becomes the spine; the model is
 * then only used for what it's actually good at: filtering to a class and
 * writing discussion questions.
 *
 * Both endpoints below return the same shape. Everything is parsed defensively
 * so an unexpected response degrades to an empty list rather than an error.
 */

const UA = "DailyHistory/1.0 (https://dailyhistory.xyz)";
const pad = (n) => String(n).padStart(2, "0");

const clip = (s, n) => {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n);
  const stop = cut.lastIndexOf(". ");
  return (stop > n * 0.5 ? cut.slice(0, stop + 1) : cut.trimEnd() + "…").trim();
};

function normalize(data, maxYear) {
  const raw = Array.isArray(data?.events)
    ? data.events
    : Array.isArray(data?.selected)
      ? data.selected
      : [];

  return raw
    .map((e) => {
      const year = Number(e?.year);
      const text = String(e?.text || "").trim();
      if (!Number.isFinite(year) || !text) return null;

      const page = Array.isArray(e.pages) ? e.pages.find((p) => p && p.content_urls) : null;
      return {
        year,
        headline: clip(text, 150),
        detail: clip(page?.extract || "", 240),
        url: page?.content_urls?.desktop?.page || null,
        title: page?.normalizedtitle || page?.title || null,
      };
    })
    .filter((e) => e && e.year <= maxYear)
    .sort((a, b) => b.year - a.year);
}

export async function onThisDay(month, day, maxYear) {
  const mm = pad(month + 1);
  const dd = pad(day);
  const urls = [
    `https://api.wikimedia.org/feed/v1/wikipedia/en/onthisday/events/${mm}/${dd}`,
    `https://en.wikipedia.org/api/rest_v1/feed/onthisday/events/${mm}/${dd}`,
  ];

  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        console.warn("wikipedia", url, res.status);
        continue;
      }
      const events = normalize(await res.json(), maxYear);
      if (events.length) return events;
    } catch (err) {
      console.warn("wikipedia fetch failed", url, err.message);
    }
  }
  return [];
}

/**
 * Spread the picks across centuries instead of returning six entries from the
 * same decade, which is what a plain "most recent first" slice would give.
 */
export function spread(events, count) {
  if (events.length <= count) return events;
  const picked = [events[0]];
  const rest = events.slice(1);
  const step = Math.max(1, Math.floor(rest.length / (count - 1)));
  for (let i = 0; i < rest.length && picked.length < count; i += step) {
    picked.push(rest[i]);
  }
  return picked.slice(0, count);
}
