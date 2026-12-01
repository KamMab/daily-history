"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";

/* ────────────────────────────────────────────────────────────
   DAILY HISTORY — an almanac of days
   Every past date has its own entry. Nothing ahead of today
   can be opened.
   ──────────────────────────────────────────────────────────── */

const C = {
  paper: "#E9E9E3",
  ink: "#16183A",
  blue: "#2438B8",
  pink: "#FF4A6A",
  dim: "#6B6F8C",
  faint: "#A5A9BE",
};

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const DOW = ["S", "M", "T", "W", "T", "F", "S"];

const pad = (n) => String(n).padStart(2, "0");
const daysInMonth = (m, y) => new Date(y, m + 1, 0).getDate();
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const yearLabel = (y) => (y < 0 ? `${Math.abs(y)} BCE` : `${y}`);

const NOW = new Date();
const TODAY = { m: NOW.getMonth(), d: NOW.getDate(), y: NOW.getFullYear() };
const TODAY_MS = new Date(TODAY.y, TODAY.m, TODAY.d).getTime();
const isAhead = (m, d, y) => new Date(y, m, d).getTime() > TODAY_MS;
const isSameDay = (m, d, y) => m === TODAY.m && d === TODAY.d && y === TODAY.y;

/* ── teacher mode options ─────────────────────────────────── */

const SUBJECTS = [
  "Any history",
  "U.S. history", "World history", "European history", "Latin American history",
  "African history", "Asian history", "Ancient civilizations",
  "Government & civics", "Science & technology", "Art & literature", "Economics",
];

const REGIONS = [
  "Anywhere", "United States", "Europe", "Latin America",
  "Africa", "Asia", "Middle East", "Oceania",
];

const GRADES = ["Elementary", "Middle school", "High school", "College"];

const ERAS = [
  { label: "Ancient world", from: -3000, to: 500 },
  { label: "Medieval", from: 500, to: 1450 },
  { label: "Early modern", from: 1450, to: 1750 },
  { label: "Age of revolutions", from: 1750, to: 1850 },
  { label: "Industrial & imperial", from: 1850, to: 1914 },
  { label: "The world wars", from: 1914, to: 1945 },
  { label: "Postwar", from: 1945, to: 2000 },
];

const YEAR_MIN = -3000;
const YEAR_MAX = TODAY.y;

const DEFAULT_CFG = {
  subject: "Any history",
  custom: "",
  region: "Anywhere",
  from: YEAR_MIN,
  to: YEAR_MAX,
  grade: "High school",
};

const subjectOf = (cfg) => (cfg.custom.trim() ? cfg.custom.trim() : cfg.subject);
const sigOf = (on, cfg) =>
  on ? `t-${slug(subjectOf(cfg))}-${slug(cfg.region)}-${cfg.from}-${cfg.to}-${slug(cfg.grade)}` : "all";

/* ── data ─────────────────────────────────────────────────── */

async function fetchDay(month, day, year, teacherOn, cfg) {
  const q = new URLSearchParams({
    m: String(month),
    d: String(day),
    y: String(year),
    teacher: teacherOn ? "1" : "0",
  });
  if (teacherOn) {
    q.set("subject", subjectOf(cfg));
    q.set("region", cfg.region);
    q.set("from", String(cfg.from));
    q.set("to", String(cfg.to));
    q.set("grade", cfg.grade);
  }
  const res = await fetch(`/api/day?${q.toString()}`);
  if (!res.ok) throw new Error("request failed");
  const json = await res.json();
  return {
    exact: json.exact || null,
    history: json.history || [],
    widened: Boolean(json.widened),
    source: json.source || null,
  };
}


async function cacheGet(key) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
async function cacheSet(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked — run without a cache */
  }
}

function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  } catch {
    /* fall through */
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand("copy");
  } catch {
    /* nothing else to try */
  }
  document.body.removeChild(ta);
  return Promise.resolve();
}

/* ── year picker ──────────────────────────────────────────── */

const AGOS = [1, 5, 10, 25, 50, 100];

function YearPicker({ year, onPick, onClose }) {
  const [page, setPage] = useState(Math.floor(year / 20) * 20);
  const [typed, setTyped] = useState("");

  const years = Array.from({ length: 20 }, (_, i) => page + i);
  const apply = () => {
    const v = parseInt(typed, 10);
    if (!Number.isNaN(v) && v >= YEAR_MIN && v <= YEAR_MAX) {
      onPick(v);
      onClose();
    }
  };

  return (
    <div className="dh-fade">
      <div className="flex items-center justify-between gap-2 mb-5">
        <div className="flex gap-1">
          <button className="dh-tick lg" onClick={() => setPage((p) => Math.max(YEAR_MIN, p - 100))} aria-label="Back 100 years">
            «
          </button>
          <button className="dh-tick lg" onClick={() => setPage((p) => Math.max(YEAR_MIN, p - 20))} aria-label="Back 20 years">
            ‹
          </button>
        </div>
        <span style={{ fontSize: "0.8rem", color: C.dim, letterSpacing: "0.1em" }}>
          {yearLabel(page)} – {yearLabel(page + 19)}
        </span>
        <div className="flex gap-1">
          <button
            className="dh-tick lg"
            disabled={page + 20 > YEAR_MAX}
            onClick={() => setPage((p) => Math.min(YEAR_MAX - 19, p + 20))}
            aria-label="Forward 20 years"
          >
            ›
          </button>
          <button
            className="dh-tick lg"
            disabled={page + 100 > YEAR_MAX}
            onClick={() => setPage((p) => Math.min(YEAR_MAX - 19, p + 100))}
            aria-label="Forward 100 years"
          >
            »
          </button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {years.map((y) => (
          <button
            key={y}
            className={`dh-yearcell ${y === year ? "is-on" : ""}`}
            disabled={y > YEAR_MAX}
            onClick={() => {
              onPick(y);
              onClose();
            }}
          >
            {yearLabel(y)}
          </button>
        ))}
      </div>

      <div className="mt-6">
        <span className="dh-label">Jump back</span>
        <div className="flex flex-wrap gap-2 mt-3">
          {AGOS.map((n) => (
            <button
              key={n}
              className="dh-chip"
              onClick={() => {
                onPick(TODAY.y - n);
                onClose();
              }}
            >
              {n} {n === 1 ? "year" : "years"}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6 flex gap-2">
        <input
          className="dh-input flex-1"
          inputMode="numeric"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && apply()}
          placeholder="Type a year"
          aria-label="Type a year"
        />
        <button className="dh-ghost" onClick={apply}>
          Go
        </button>
      </div>

      <button className="dh-link mt-5" onClick={onClose}>
        Back to the calendar
      </button>
    </div>
  );
}

/* ── calendar ─────────────────────────────────────────────── */

function Calendar({ month, day, year, onPick, onMonth, onYear }) {
  const [yearOpen, setYearOpen] = useState(false);
  const first = new Date(year, month, 1).getDay();
  const total = daysInMonth(month, year);
  const cells = [...Array(first).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];
  const nextBlocked = isAhead(month + 1 > 11 ? 0 : month + 1, 1, month + 1 > 11 ? year + 1 : year);

  return (
    <div className="dh-card">
      {yearOpen ? (
        <YearPicker year={year} onPick={onYear} onClose={() => setYearOpen(false)} />
      ) : (
        <div className="dh-fade">
          <div className="flex items-center justify-between mb-6">
            <button className="dh-round" onClick={() => onMonth(-1)} aria-label="Previous month">
              ‹
            </button>
            <div className="text-center">
              <div className="dh-display" style={{ fontSize: "1.5rem", color: C.ink }}>
                {MONTHS[month]}
              </div>
              <button className="dh-yearbtn mt-1" onClick={() => setYearOpen(true)}>
                {yearLabel(year)}
                <span style={{ color: C.faint, marginLeft: "0.4rem", fontSize: "0.65rem" }}>change</span>
              </button>
            </div>
            <button
              className="dh-round"
              onClick={() => onMonth(1)}
              disabled={nextBlocked}
              aria-label="Next month"
            >
              ›
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 mb-3">
            {DOW.map((d, i) => (
              <div
                key={i}
                className="text-center"
                style={{ fontSize: "0.6rem", color: C.faint, letterSpacing: "0.12em" }}
              >
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {cells.map((d, i) =>
              d === null ? (
                <div key={i} />
              ) : (
                <button
                  key={i}
                  onClick={() => onPick(month, d)}
                  disabled={isAhead(month, d, year)}
                  className={`dh-day ${d === day ? "is-on" : ""} ${isSameDay(month, d, year) ? "is-today" : ""}`}
                  aria-label={`${MONTHS[month]} ${d}, ${yearLabel(year)}`}
                  aria-current={d === day ? "date" : undefined}
                >
                  <span>{d}</span>
                </button>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ── teacher panel ────────────────────────────────────────── */

function TeacherPanel({ cfg, setCfg }) {
  const span = YEAR_MAX - YEAR_MIN;
  const left = ((cfg.from - YEAR_MIN) / span) * 100;
  const right = ((cfg.to - YEAR_MIN) / span) * 100;

  const setFrom = (v) => setCfg((c) => ({ ...c, from: Math.min(Number(v), c.to - 10) }));
  const setTo = (v) => setCfg((c) => ({ ...c, to: Math.max(Number(v), c.from + 10) }));

  return (
    <div className="dh-card dh-fade">
      <div className="dh-eyebrow">Set up your class</div>

      <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-5">
        <label className="block">
          <span className="dh-label">Course</span>
          <select
            className="dh-select mt-2 w-full"
            value={cfg.subject}
            onChange={(e) => setCfg((c) => ({ ...c, subject: e.target.value, custom: "" }))}
          >
            {SUBJECTS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="dh-label">Where in the world</span>
          <select
            className="dh-select mt-2 w-full"
            value={cfg.region}
            onChange={(e) => setCfg((c) => ({ ...c, region: e.target.value }))}
          >
            {REGIONS.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </label>
      </div>

      <label className="block mt-5">
        <span className="dh-label">Or name your class yourself</span>
        <input
          className="dh-input mt-2 w-full"
          value={cfg.custom}
          onChange={(e) => setCfg((c) => ({ ...c, custom: e.target.value }))}
          placeholder="AP U.S. History, Unit 3: Sectionalism"
        />
      </label>

      <div className="mt-8">
        <div className="flex items-baseline justify-between gap-3 flex-wrap">
          <span className="dh-label">Years you cover</span>
          <span className="dh-year" style={{ fontSize: "1.15rem" }}>
            {yearLabel(cfg.from)} — {yearLabel(cfg.to)}
          </span>
        </div>

        <div className="dh-range mt-4">
          <div className="dh-track" />
          <div className="dh-fill" style={{ left: `${left}%`, width: `${right - left}%` }} />
          <input
            type="range" min={YEAR_MIN} max={YEAR_MAX} step={10}
            value={cfg.from} onChange={(e) => setFrom(e.target.value)} aria-label="Earliest year"
          />
          <input
            type="range" min={YEAR_MIN} max={YEAR_MAX} step={10}
            value={cfg.to} onChange={(e) => setTo(e.target.value)} aria-label="Latest year"
          />
        </div>

        <div className="flex flex-wrap gap-2 mt-5">
          {ERAS.map((e) => {
            const on = cfg.from === e.from && cfg.to === e.to;
            return (
              <button
                key={e.label}
                className={`dh-chip ${on ? "is-on" : ""}`}
                onClick={() => setCfg((c) => ({ ...c, from: e.from, to: e.to }))}
              >
                {e.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-8">
        <span className="dh-label">Who you're teaching</span>
        <div className="dh-segment mt-3" role="group" aria-label="Grade level">
          <div
            className="dh-thumb"
            style={{
              width: `calc((100% - 0.6rem) / ${GRADES.length})`,
              transform: `translateX(${GRADES.indexOf(cfg.grade) * 100}%)`,
            }}
          />
          {GRADES.map((g) => (
            <button
              key={g}
              className={`dh-seg ${cfg.grade === g ? "is-on" : ""}`}
              onClick={() => setCfg((c) => ({ ...c, grade: g }))}
              aria-pressed={cfg.grade === g}
            >
              {g}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── email signup ─────────────────────────────────────────── */

const CADENCE = [
  { id: "daily", label: "Daily", note: "one day, every morning" },
  { id: "weekly", label: "Weekly", note: "the week, on Sundays" },
  { id: "monthly", label: "Monthly", note: "the month, on the 1st" },
];

function Signup({ teacherOn, cfg }) {
  const [email, setEmail] = useState("");
  const [cadence, setCadence] = useState("daily");
  const [state, setState] = useState("idle");
  const [saved, setSaved] = useState(null);

  useEffect(() => {
    (async () => {
      const s = await cacheGet("daily-history:subscription");
      if (s) {
        setSaved(s);
        setState("done");
      }
    })();
  }, []);

  const submit = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setState("error");
      return;
    }
    setState("saving");
    const record = {
      email,
      cadence,
      at: new Date().toISOString(),
      class: teacherOn
        ? { subject: subjectOf(cfg), region: cfg.region, from: cfg.from, to: cfg.to, grade: cfg.grade }
        : null,
    };
    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(record),
      });
      if (!res.ok) throw new Error("signup failed");
    } catch {
      setState("error");
      return;
    }
    await cacheSet("daily-history:subscription", record);
    setTimeout(() => {
      setSaved(record);
      setState("done");
    }, 420);
  };

  const index = CADENCE.findIndex((c) => c.id === cadence);
  const chosen = saved ? CADENCE.find((c) => c.id === saved.cadence) : null;

  return (
    <div className="dh-card dh-signup">
      {state === "done" && saved ? (
        <div className="dh-fade">
          <div className="dh-eyebrow">You're on the list</div>
          <h2 className="dh-display mt-3" style={{ fontSize: "clamp(1.6rem, 4vw, 2.2rem)", color: C.ink }}>
            {chosen.label} letters, heading to {saved.email}
          </h2>
          <p className="mt-3" style={{ color: C.dim, lineHeight: 1.7, maxWidth: "46ch" }}>
            You'll get {chosen.note}
            {saved.class
              ? `, kept to ${saved.class.subject} between ${yearLabel(saved.class.from)} and ${yearLabel(saved.class.to)}`
              : ""}
            . Nothing else, ever.
          </p>
          <button
            className="dh-link mt-6"
            onClick={() => {
              setEmail(saved.email);
              setCadence(saved.cadence);
              setState("idle");
            }}
          >
            Change how often
          </button>
        </div>
      ) : (
        <div className="dh-fade">
          <div className="dh-eyebrow">The letters</div>
          <h2 className="dh-display mt-3" style={{ fontSize: "clamp(1.8rem, 4.5vw, 2.6rem)", color: C.ink }}>
            Have the past turn up on its own
          </h2>
          <p className="mt-3" style={{ color: C.dim, lineHeight: 1.7, maxWidth: "48ch" }}>
            Choose a rhythm. Each letter gathers what happened across that stretch of the calendar
            {teacherOn ? ", filtered to the class you set up above." : "."}
          </p>

          <div className="dh-segment mt-8" style={{ maxWidth: "26rem" }} role="group" aria-label="How often">
            <div
              className="dh-thumb"
              style={{ width: "calc((100% - 0.6rem) / 3)", transform: `translateX(${index * 100}%)` }}
            />
            {CADENCE.map((c) => (
              <button
                key={c.id}
                className={`dh-seg ${cadence === c.id ? "is-on" : ""}`}
                onClick={() => setCadence(c.id)}
                aria-pressed={cadence === c.id}
              >
                {c.label}
              </button>
            ))}
          </div>

          <p className="mt-3" style={{ fontSize: "0.82rem", color: C.faint }}>
            {CADENCE[index].note.charAt(0).toUpperCase() + CADENCE[index].note.slice(1)}.
          </p>

          <div className="mt-6 flex flex-col sm:flex-row gap-3">
            <input
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (state === "error") setState("idle");
              }}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              placeholder="you@example.com"
              className="dh-input flex-1"
              aria-label="Email address"
            />
            <button className="dh-btn" onClick={submit} disabled={state === "saving"}>
              {state === "saving" ? "Signing you up…" : "Sign me up"}
            </button>
          </div>

          {state === "error" && (
            <p className="mt-3 dh-fade" style={{ fontSize: "0.82rem", color: C.pink }}>
              That address is missing an @ or a domain — give it another look.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/* ── page ─────────────────────────────────────────────────── */

export default function DailyHistory() {
  const [month, setMonth] = useState(TODAY.m);
  const [day, setDay] = useState(TODAY.d);
  const [year, setYear] = useState(TODAY.y);
  const [data, setData] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ready | empty | error
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const [teacherOn, setTeacherOn] = useState(false);
  const [cfg, setCfg] = useState(DEFAULT_CFG);
  const [panelOpen, setPanelOpen] = useState(false);

  const onToday = isSameDay(month, day, year);
  const sig = useMemo(() => sigOf(teacherOn, cfg), [teacherOn, cfg]);
  const fullDate = `${MONTHS[month]} ${day}, ${yearLabel(year)}`;

  useEffect(() => {
    (async () => {
      const t = await cacheGet("daily-history:teacher");
      if (t && t.cfg) {
        setCfg({ ...DEFAULT_CFG, ...t.cfg });
        if (t.on) {
          setTeacherOn(true);
          setPanelOpen(true);
        }
      }
    })();
  }, []);

  useEffect(() => {
    cacheSet("daily-history:teacher", { on: teacherOn, cfg });
  }, [teacherOn, cfg]);

  const load = useCallback(async (m, d, y, s, on, config) => {
    setStatus("loading");
    setData(null);
    setOpen(false);
    const key = `daily-history:v1:day:${s}:${y}-${pad(m + 1)}-${pad(d)}`;
    const cached = await cacheGet(key);
    if (cached) {
      setData(cached);
      setStatus(cached.exact || cached.history.length ? "ready" : "empty");
      return;
    }
    try {
      let r;
      try {
        r = await fetchDay(m, d, y, on, config);
      } catch {
        await new Promise((done) => setTimeout(done, 1200));
        r = await fetchDay(m, d, y, on, config);
      }
      setData(r);
      const any = r.exact || r.history.length;
      setStatus(any ? "ready" : "empty");
      if (any) cacheSet(key, r);
    } catch {
      setStatus("error");
    }
  }, []);

  /* debounced so dragging the era slider doesn't fire a request per step */
  useEffect(() => {
    const t = setTimeout(() => load(month, day, year, sig, teacherOn, cfg), 420);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, day, year, sig, load]);

  const goTo = (m, d, y) => {
    const dd = Math.min(d, daysInMonth(m, y));
    if (isAhead(m, dd, y)) {
      setMonth(TODAY.m);
      setDay(TODAY.d);
      setYear(TODAY.y);
      return;
    }
    setMonth(m);
    setDay(dd);
    setYear(y);
  };

  const pick = (m, d) => goTo(m, d, year);

  const shiftMonth = (dir) => {
    const next = month + dir;
    const y = next > 11 ? year + 1 : next < 0 ? year - 1 : year;
    const m = (next + 12) % 12;
    if (isAhead(m, 1, y)) return;
    const dd = Math.min(day, daysInMonth(m, y));
    goTo(m, dd, y);
  };

  const setYearSafe = (y) => goTo(month, day, y);

  const randomDate = () => {
    const lo = teacherOn ? Math.max(cfg.from, YEAR_MIN) : 1750;
    const hi = teacherOn ? Math.min(cfg.to, TODAY.y) : TODAY.y;
    let y = lo + Math.floor(Math.random() * Math.max(1, hi - lo + 1));
    const m = Math.floor(Math.random() * 12);
    const d = Math.floor(Math.random() * daysInMonth(m, y === 0 ? 2024 : y)) + 1;
    if (isAhead(m, d, y)) y -= 1;
    goTo(m, d, y);
  };

  const onDateInput = (e) => {
    const v = e.target.value;
    if (!v) return;
    const [y, m, d] = v.split("-").map(Number);
    goTo(m - 1, d, y);
  };

  const exact = data && data.exact;
  const history = (data && data.history) || [];
  const lead = exact || history[0];
  const rest = exact ? history : history.slice(1);

  const copyForClass = async () => {
    if (!lead) return;
    const all = exact ? [exact, ...history] : history;
    const head = `${fullDate} — ${teacherOn ? subjectOf(cfg) : "on this day in history"}`;
    const body = all
      .map((f) => {
        const q = f.prompt ? `\n   Discussion: ${f.prompt}` : "";
        return `${yearLabel(f.year)} — ${f.headline}\n   ${f.detail}${q}`;
      })
      .join("\n\n");
    await copyText(`${head}\n\n${body}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  return (
    <div className="dh-root">
      <style
        dangerouslySetInnerHTML={{
          __html: `
@import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,300;9..144,400;9..144,600&family=Manrope:wght@400;500;600;700&display=swap');

.dh-root {
  position: relative; overflow: hidden; min-height: 100%;
  padding-bottom: 4rem; color: ${C.ink};
  font-family: 'Manrope', ui-sans-serif, system-ui, sans-serif;
  background:
    radial-gradient(120% 80% at 10% -5%, rgba(36,56,184,0.16) 0%, rgba(36,56,184,0) 55%),
    radial-gradient(90% 70% at 94% 10%, rgba(255,74,106,0.16) 0%, rgba(255,74,106,0) 58%),
    ${C.paper};
}
.dh-drift {
  position: absolute; top: -20%; left: 6%;
  width: 46rem; height: 46rem; pointer-events: none;
  background: radial-gradient(circle, rgba(36,56,184,0.14) 0%, rgba(255,74,106,0.10) 44%, rgba(0,0,0,0) 68%);
  filter: blur(16px);
  animation: dh-drift 36s ease-in-out infinite alternate;
}
@keyframes dh-drift {
  from { transform: translate3d(-6%, -3%, 0) scale(1); }
  to   { transform: translate3d(12%, 8%, 0) scale(1.16); }
}
.dh-wrap { position: relative; max-width: 1060px; margin: 0 auto; padding: 0 1.5rem; }
.dh-display {
  font-family: 'Fraunces', Georgia, serif; font-weight: 400;
  font-variation-settings: 'SOFT' 40, 'WONK' 1;
  letter-spacing: -0.015em; line-height: 1.1;
}
.dh-eyebrow {
  font-size: 0.66rem; font-weight: 600; letter-spacing: 0.24em;
  text-transform: uppercase; color: ${C.blue};
}
.dh-label {
  font-size: 0.7rem; font-weight: 600; letter-spacing: 0.16em;
  text-transform: uppercase; color: ${C.dim};
}
.dh-card {
  background: rgba(255,255,255,0.52);
  border: 1px solid rgba(255,255,255,0.8);
  border-radius: 28px; padding: 1.9rem;
  backdrop-filter: blur(14px);
  box-shadow: 0 18px 50px -30px rgba(22,24,58,0.45);
}
.dh-signup { padding: 2.4rem; }
.dh-btn {
  font-family: inherit; font-weight: 600; font-size: 0.95rem;
  color: ${C.paper};
  background: linear-gradient(135deg, ${C.blue} 0%, #4457E0 100%);
  border: 0; border-radius: 999px; padding: 0.9rem 1.7rem;
  box-shadow: 0 12px 26px -12px rgba(36,56,184,0.8);
  transition: transform 380ms cubic-bezier(.22,1,.36,1), box-shadow 380ms cubic-bezier(.22,1,.36,1), opacity 200ms;
}
.dh-btn:hover { transform: translateY(-2px); box-shadow: 0 18px 34px -12px rgba(36,56,184,0.85); }
.dh-btn:active { transform: translateY(0); }
.dh-btn:disabled { opacity: 0.7; }
.dh-ghost {
  font-family: inherit; font-weight: 600; font-size: 0.88rem;
  color: ${C.blue}; background: rgba(255,255,255,0.7);
  border: 1px solid rgba(36,56,184,0.24); border-radius: 999px;
  padding: 0.75rem 1.4rem;
  transition: transform 380ms cubic-bezier(.22,1,.36,1), background 300ms, border-color 300ms;
}
.dh-ghost:hover { transform: translateY(-2px); background: #fff; border-color: rgba(36,56,184,0.45); }
.dh-input, .dh-select {
  font-family: inherit; font-size: 0.95rem; color: ${C.ink};
  background: rgba(255,255,255,0.75);
  border: 1px solid rgba(22,24,58,0.14);
  border-radius: 999px; padding: 0.85rem 1.25rem; min-width: 0;
  transition: border-color 300ms, box-shadow 300ms, background 300ms;
}
.dh-select {
  appearance: none; -webkit-appearance: none; cursor: pointer; padding-right: 2.4rem;
  background-image: linear-gradient(45deg, transparent 50%, ${C.blue} 50%), linear-gradient(135deg, ${C.blue} 50%, transparent 50%);
  background-position: calc(100% - 1.25rem) 55%, calc(100% - 1rem) 55%;
  background-size: 5px 5px, 5px 5px; background-repeat: no-repeat;
}
.dh-input::placeholder { color: ${C.faint}; }
.dh-input:focus, .dh-select:focus {
  outline: none; background: #fff;
  border-color: rgba(36,56,184,0.5);
  box-shadow: 0 0 0 4px rgba(36,56,184,0.12);
}
.dh-link {
  font-family: inherit; font-size: 0.85rem; font-weight: 600;
  color: ${C.blue}; background: none; border: 0; padding: 0;
  border-bottom: 1px solid rgba(36,56,184,0.35);
  transition: border-color 300ms, opacity 300ms;
}
.dh-link:hover { border-color: ${C.blue}; opacity: 0.75; }
.dh-round {
  width: 2.6rem; height: 2.6rem; font-size: 1.2rem; line-height: 1;
  color: ${C.dim}; background: rgba(255,255,255,0.6);
  border: 1px solid rgba(22,24,58,0.08); border-radius: 999px;
  transition: background 300ms, color 300ms, transform 300ms cubic-bezier(.22,1,.36,1), opacity 300ms;
}
.dh-round:hover:not(:disabled) { background: #fff; color: ${C.blue}; transform: scale(1.06); }
.dh-round:disabled { opacity: 0.28; cursor: not-allowed; }
.dh-tick {
  font-size: 0.8rem; line-height: 1; width: 1.4rem; height: 1.4rem;
  color: ${C.faint}; background: none; border: 0; border-radius: 999px;
  transition: color 250ms, background 250ms, opacity 250ms;
}
.dh-tick.lg { width: 1.9rem; height: 1.9rem; font-size: 0.95rem; color: ${C.dim}; }
.dh-tick:hover:not(:disabled) { color: ${C.blue}; background: rgba(36,56,184,0.08); }
.dh-tick:disabled { opacity: 0.25; cursor: not-allowed; }
.dh-yearbtn {
  font-family: inherit; font-size: 0.8rem; font-weight: 600;
  letter-spacing: 0.08em; color: ${C.blue};
  background: rgba(36,56,184,0.07); border: 0; border-radius: 999px;
  padding: 0.3rem 0.85rem;
  transition: background 300ms, transform 300ms cubic-bezier(.22,1,.36,1);
}
.dh-yearbtn:hover { background: rgba(36,56,184,0.14); transform: translateY(-1px); }
.dh-yearcell {
  font-family: inherit; font-size: 0.82rem; color: ${C.ink};
  background: rgba(255,255,255,0.6);
  border: 1px solid rgba(22,24,58,0.08); border-radius: 14px;
  padding: 0.6rem 0.2rem;
  transition: all 280ms cubic-bezier(.22,1,.36,1);
}
.dh-yearcell:hover:not(:disabled) { background: #fff; color: ${C.blue}; transform: translateY(-2px); }
.dh-yearcell.is-on {
  color: ${C.paper}; border-color: transparent;
  background: linear-gradient(135deg, ${C.blue} 0%, #4457E0 100%);
  box-shadow: 0 8px 18px -10px rgba(36,56,184,0.9);
}
.dh-yearcell:disabled { opacity: 0.22; cursor: not-allowed; }
.dh-day {
  position: relative; aspect-ratio: 1 / 1;
  font-family: inherit; font-size: 0.82rem; color: ${C.ink};
  background: none; border: 0; border-radius: 999px;
  transition: color 280ms ease, opacity 280ms ease;
}
.dh-day::before {
  content: ''; position: absolute; inset: 8%; border-radius: 999px;
  background: linear-gradient(135deg, ${C.blue} 0%, #4457E0 100%);
  transform: scale(0.2); opacity: 0;
  transition: transform 420ms cubic-bezier(.34,1.4,.5,1), opacity 300ms ease;
}
.dh-day span { position: relative; }
.dh-day:hover:not(:disabled)::before { transform: scale(0.86); opacity: 0.16; }
.dh-day.is-on { color: ${C.paper}; }
.dh-day.is-on::before { transform: scale(1); opacity: 1; box-shadow: 0 8px 18px -8px rgba(36,56,184,0.85); }
.dh-day.is-today:not(.is-on) span::after {
  content: ''; position: absolute; left: 50%; bottom: -0.42rem;
  width: 3px; height: 3px; border-radius: 999px;
  background: ${C.pink}; transform: translateX(-50%);
}
.dh-day:disabled { opacity: 0.22; cursor: not-allowed; }
.dh-segment {
  position: relative; display: flex;
  background: rgba(255,255,255,0.6);
  border: 1px solid rgba(22,24,58,0.08);
  border-radius: 999px; padding: 0.3rem;
}
.dh-thumb {
  position: absolute; top: 0.3rem; bottom: 0.3rem; left: 0.3rem;
  border-radius: 999px;
  background: linear-gradient(135deg, ${C.blue} 0%, #4457E0 100%);
  box-shadow: 0 8px 20px -10px rgba(36,56,184,0.9);
  transition: transform 520ms cubic-bezier(.22,1,.36,1);
}
.dh-seg {
  position: relative; flex: 1 1 0;
  font-family: inherit; font-size: 0.85rem; font-weight: 600;
  color: ${C.dim}; background: none; border: 0; border-radius: 999px;
  padding: 0.65rem 0.4rem; white-space: nowrap;
  transition: color 320ms ease;
}
.dh-seg.is-on { color: ${C.paper}; }
.dh-chip {
  font-family: inherit; font-size: 0.78rem; font-weight: 500;
  color: ${C.dim}; background: rgba(255,255,255,0.65);
  border: 1px solid rgba(22,24,58,0.1); border-radius: 999px;
  padding: 0.45rem 0.95rem;
  transition: all 300ms cubic-bezier(.22,1,.36,1);
}
.dh-chip:hover { color: ${C.blue}; border-color: rgba(36,56,184,0.4); transform: translateY(-1px); }
.dh-chip.is-on { color: ${C.paper}; background: ${C.ink}; border-color: ${C.ink}; }
.dh-range { position: relative; height: 2.4rem; }
.dh-track {
  position: absolute; top: 50%; left: 0; right: 0; height: 4px;
  transform: translateY(-50%); background: rgba(22,24,58,0.12); border-radius: 999px;
}
.dh-fill {
  position: absolute; top: 50%; height: 4px; transform: translateY(-50%);
  background: linear-gradient(90deg, ${C.blue} 0%, ${C.pink} 100%);
  border-radius: 999px; transition: left 220ms ease, width 220ms ease;
}
.dh-range input[type=range] {
  position: absolute; top: 0; left: 0; width: 100%; height: 2.4rem; margin: 0;
  background: none; pointer-events: none; -webkit-appearance: none; appearance: none;
}
.dh-range input[type=range]:focus { outline: none; }
.dh-range input[type=range]::-webkit-slider-thumb {
  -webkit-appearance: none; pointer-events: auto;
  width: 1.25rem; height: 1.25rem; border-radius: 999px;
  background: ${C.paper}; border: 2px solid ${C.blue};
  box-shadow: 0 4px 12px -4px rgba(22,24,58,0.6); cursor: grab;
  transition: transform 260ms cubic-bezier(.34,1.4,.5,1);
}
.dh-range input[type=range]::-webkit-slider-thumb:hover { transform: scale(1.15); }
.dh-range input[type=range]::-moz-range-thumb {
  pointer-events: auto; width: 1.15rem; height: 1.15rem; border-radius: 999px;
  background: ${C.paper}; border: 2px solid ${C.blue};
  box-shadow: 0 4px 12px -4px rgba(22,24,58,0.6); cursor: grab;
}
.dh-switch {
  position: relative; width: 3.1rem; height: 1.7rem;
  border: 1px solid rgba(22,24,58,0.12);
  background: rgba(255,255,255,0.7); border-radius: 999px;
  transition: background 380ms ease, border-color 380ms ease;
}
.dh-switch::after {
  content: ''; position: absolute; top: 50%; left: 0.22rem;
  width: 1.15rem; height: 1.15rem; border-radius: 999px;
  background: ${C.dim}; transform: translateY(-50%);
  transition: transform 480ms cubic-bezier(.22,1,.36,1), background 380ms ease;
}
.dh-switch.is-on { background: ${C.blue}; border-color: ${C.blue}; }
.dh-switch.is-on::after { background: ${C.paper}; transform: translate(1.35rem, -50%); }
.dh-plus {
  position: relative; width: 3.1rem; height: 3.1rem; flex: none;
  border: 0; border-radius: 999px; background: rgba(255,255,255,0.75);
  box-shadow: 0 10px 26px -14px rgba(22,24,58,0.7);
  transition: transform 520ms cubic-bezier(.22,1,.36,1), background 300ms;
}
.dh-plus::before, .dh-plus::after {
  content: ''; position: absolute; top: 50%; left: 50%;
  background: ${C.blue}; border-radius: 2px; transform: translate(-50%, -50%);
}
.dh-plus::before { width: 1.1rem; height: 1.5px; }
.dh-plus::after { width: 1.5px; height: 1.1rem; }
.dh-plus:hover { transform: scale(1.06); background: #fff; }
.dh-plus.is-open { transform: rotate(135deg); }
.dh-plus.is-open:hover { transform: rotate(135deg) scale(1.06); }
.dh-more {
  display: grid; grid-template-rows: 0fr; opacity: 0;
  transition: grid-template-rows 620ms cubic-bezier(.22,1,.36,1), opacity 420ms ease;
}
.dh-more.is-open { grid-template-rows: 1fr; opacity: 1; }
.dh-more > div { overflow: hidden; }
.dh-entry { border-top: 1px solid rgba(22,24,58,0.1); }
.dh-year {
  font-family: 'Fraunces', Georgia, serif;
  font-variation-settings: 'SOFT' 60, 'WONK' 1;
  font-weight: 300; color: ${C.blue};
}
.dh-tag {
  font-size: 0.6rem; font-weight: 600; letter-spacing: 0.16em;
  text-transform: uppercase; color: ${C.pink};
  background: rgba(255,74,106,0.12); border-radius: 999px;
  padding: 0.28rem 0.7rem;
}
.dh-badge {
  font-size: 0.6rem; font-weight: 600; letter-spacing: 0.16em;
  text-transform: uppercase; color: ${C.paper};
  background: ${C.ink}; border-radius: 999px; padding: 0.28rem 0.7rem;
}
.dh-src {
  color: inherit;
  text-decoration: none;
  border-bottom: 1px solid rgba(36,56,184,0.3);
  transition: border-color 250ms ease, color 250ms ease;
}
.dh-src:hover { color: ${C.blue}; border-color: ${C.blue}; }
.dh-ask {
  border-left: 2px solid rgba(255,74,106,0.5); padding-left: 0.9rem;
  font-size: 0.88rem; line-height: 1.6; color: ${C.ink};
}
.dh-skel {
  height: 0.85rem; border-radius: 999px;
  background: linear-gradient(90deg, rgba(22,24,58,0.07) 0%, rgba(22,24,58,0.14) 50%, rgba(22,24,58,0.07) 100%);
  background-size: 200% 100%;
  animation: dh-shimmer 1.8s ease-in-out infinite;
}
@keyframes dh-shimmer { from { background-position: 140% 0; } to { background-position: -40% 0; } }
@keyframes dh-dissolve {
  from { opacity: 0; filter: blur(12px); transform: translateY(14px) scale(0.985); }
  to   { opacity: 1; filter: blur(0); transform: none; }
}
.dh-dissolve { animation: dh-dissolve 780ms cubic-bezier(.22,1,.36,1) both; }
@keyframes dh-fade { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
.dh-fade { animation: dh-fade 620ms cubic-bezier(.22,1,.36,1) both; }
.dh-panelwrap {
  display: grid; grid-template-rows: 0fr; opacity: 0;
  transition: grid-template-rows 620ms cubic-bezier(.22,1,.36,1), opacity 420ms ease;
}
.dh-panelwrap.is-open { grid-template-rows: 1fr; opacity: 1; }
.dh-panelwrap > div { overflow: hidden; }
.dh-root button:focus-visible, .dh-root input:focus-visible, .dh-root select:focus-visible {
  outline: 2px solid ${C.pink}; outline-offset: 3px;
}
@media (prefers-reduced-motion: reduce) {
  .dh-root *, .dh-root *::before, .dh-root *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
        `,
        }}
      />

      <div className="dh-drift" aria-hidden="true" />

      <div className="dh-wrap">
        {/* masthead */}
        <header className="flex flex-wrap items-center justify-between gap-4 py-8">
          <div className="dh-display" style={{ fontSize: "1.3rem", color: C.ink }}>
            Daily History
            <span style={{ color: C.faint, fontSize: "0.95rem" }}> · an almanac of days</span>
          </div>

          <button
            className="flex items-center gap-3"
            onClick={() => {
              const next = !teacherOn;
              setTeacherOn(next);
              setPanelOpen(next);
            }}
            aria-pressed={teacherOn}
          >
            <span style={{ fontSize: "0.8rem", fontWeight: 600, color: teacherOn ? C.blue : C.dim }}>
              Teacher mode
            </span>
            <span className={`dh-switch ${teacherOn ? "is-on" : ""}`} aria-hidden="true" />
          </button>
        </header>

        {/* teacher setup */}
        <div className={`dh-panelwrap ${teacherOn && panelOpen ? "is-open" : ""}`}>
          <div>
            <div className="pb-8">
              <TeacherPanel cfg={cfg} setCfg={setCfg} />
            </div>
          </div>
        </div>

        {/* hero */}
        <section className="pt-4 pb-14">
          <div className="flex items-center gap-4 flex-wrap">
            <span className="dh-eyebrow">{onToday ? "Today" : "That day"}</span>
            {teacherOn && (
              <button className="dh-link dh-fade" onClick={() => setPanelOpen((p) => !p)}>
                {panelOpen ? "Hide class setup" : "Class setup"}
              </button>
            )}
          </div>

          {teacherOn && (
            <div className="flex flex-wrap gap-2 mt-4 dh-fade">
              <span className="dh-chip is-on">{subjectOf(cfg)}</span>
              {cfg.region !== "Anywhere" && <span className="dh-chip">{cfg.region}</span>}
              <span className="dh-chip">
                {yearLabel(cfg.from)}–{yearLabel(cfg.to)}
              </span>
              <span className="dh-chip">{cfg.grade}</span>
            </div>
          )}

          <h1
            key={`${year}-${month}-${day}`}
            className="dh-display dh-dissolve mt-5"
            style={{ fontSize: "clamp(2.5rem, 8vw, 5.4rem)", color: C.ink, lineHeight: 0.98 }}
          >
            {MONTHS[month]} {day},{" "}
            <span style={{ color: C.blue }}>{yearLabel(year)}</span>
          </h1>

          <div className="mt-10" style={{ maxWidth: "64ch" }}>
            {status === "loading" && (
              <div className="dh-fade">
                <div className="dh-skel" style={{ width: "5rem", height: "1.6rem" }} />
                <div className="dh-skel mt-5" style={{ width: "92%", height: "1.4rem" }} />
                <div className="dh-skel mt-3" style={{ width: "70%", height: "1.4rem" }} />
                <div className="dh-skel mt-6" style={{ width: "100%" }} />
                <div className="dh-skel mt-3" style={{ width: "84%" }} />
                <p className="mt-8" style={{ fontSize: "0.85rem", color: C.faint }}>
                  Looking through {fullDate}
                  {teacherOn ? ` for ${subjectOf(cfg)}` : ""}…
                </p>
              </div>
            )}

            {status === "empty" && (
              <div className="dh-fade">
                <p style={{ fontSize: "1.05rem", lineHeight: 1.7, color: C.dim }}>
                  Nothing came back for {MONTHS[month]} {day} at all, which is unusual. Try another day.
                </p>
                <div className="flex gap-3 mt-6 flex-wrap">
                  <button className="dh-btn" onClick={randomDate}>
                    Try another day
                  </button>
                  {teacherOn && (
                    <button className="dh-ghost" onClick={() => setPanelOpen(true)}>
                      Adjust the class
                    </button>
                  )}
                </div>
              </div>
            )}

            {status === "error" && (
              <div className="dh-fade">
                <p style={{ fontSize: "1.05rem", lineHeight: 1.7, color: C.dim }}>
                  This day's record didn't come through. One more try usually does it.
                </p>
                <button
                  className="dh-btn mt-6"
                  onClick={() => load(month, day, year, sig, teacherOn, cfg)}
                >
                  Look again
                </button>
              </div>
            )}

            {status === "ready" && lead && (
              <div key={`f-${year}-${month}-${day}-${sig}`} className="dh-dissolve">
                {!exact && (
                  <p className="mb-6" style={{ fontSize: "0.9rem", lineHeight: 1.7, color: C.faint }}>
                    {data.widened
                      ? `Nothing on ${fullDate} fits the class you set up — but here's a wider look through history.`
                      : `Nothing much happened on ${fullDate} itself — but here's a look through history.`}
                  </p>
                )}

                <div className="flex items-center gap-4 flex-wrap">
                  <span className="dh-year" style={{ fontSize: "2.6rem", lineHeight: 1 }}>
                    {yearLabel(lead.year)}
                  </span>
                  {exact && <span className="dh-badge">That exact day</span>}
                  {lead.tag && <span className="dh-tag">{lead.tag}</span>}
                </div>

                <h2
                  className="dh-display mt-4"
                  style={{ fontSize: "clamp(1.5rem, 3.6vw, 2.2rem)", color: C.ink }}
                >
                  {lead.url ? (
                    <a href={lead.url} target="_blank" rel="noopener noreferrer" className="dh-src">
                      {lead.headline}
                    </a>
                  ) : (
                    lead.headline
                  )}
                </h2>
                <p className="mt-4" style={{ fontSize: "1.05rem", lineHeight: 1.75, color: C.dim }}>
                  {lead.detail}
                </p>

                {teacherOn && lead.prompt && (
                  <p className="dh-ask mt-5">
                    <span style={{ color: C.pink, fontWeight: 600 }}>Ask the room · </span>
                    {lead.prompt}
                  </p>
                )}

                <div className="mt-9 flex items-center gap-4 flex-wrap">
                  {rest.length > 0 && (
                    <>
                      <button
                        className={`dh-plus ${open ? "is-open" : ""}`}
                        onClick={() => setOpen((o) => !o)}
                        aria-expanded={open}
                        aria-controls="dh-more"
                        aria-label={open ? "Hide the other events" : "Show the other events"}
                      />
                      <span style={{ fontSize: "0.9rem", color: C.dim }}>
                        {open
                          ? "That's the day"
                          : `${rest.length} more on ${MONTHS[month]} ${day}, before ${yearLabel(year)}`}
                      </span>
                    </>
                  )}
                  {teacherOn && (
                    <button className="dh-ghost" onClick={copyForClass}>
                      {copied ? "Copied" : "Copy the day"}
                    </button>
                  )}
                </div>

                {rest.length > 0 && (
                  <div id="dh-more" className={`dh-more mt-8 ${open ? "is-open" : ""}`}>
                    <div>
                      {rest.map((f, i) => (
                        <div key={i} className="dh-entry flex gap-6 py-6">
                          <div className="dh-year" style={{ fontSize: "1.4rem", minWidth: "5rem" }}>
                            {yearLabel(f.year)}
                          </div>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: "1.02rem", lineHeight: 1.45 }}>
                              {f.url ? (
                                <a href={f.url} target="_blank" rel="noopener noreferrer" className="dh-src">
                                  {f.headline}
                                </a>
                              ) : (
                                f.headline
                              )}
                            </div>
                            <p className="mt-2" style={{ fontSize: "0.94rem", lineHeight: 1.7, color: C.dim }}>
                              {f.detail}
                            </p>
                            {teacherOn && f.prompt && (
                              <p className="dh-ask mt-3">
                                <span style={{ color: C.pink, fontWeight: 600 }}>Ask the room · </span>
                                {f.prompt}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* pickers */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-14">
          <Calendar
            month={month}
            day={day}
            year={year}
            onPick={pick}
            onMonth={shiftMonth}
            onYear={setYearSafe}
          />

          <div className="flex flex-col gap-6">
            <div className="dh-card">
              <div className="dh-eyebrow">Somewhere behind us</div>
              <p className="mt-3 mb-6" style={{ lineHeight: 1.7, color: C.dim }}>
                Let the calendar choose a day and a year. You'll land somewhere you weren't looking
                {teacherOn ? `, inside ${yearLabel(cfg.from)}–${yearLabel(cfg.to)}` : ""}.
              </p>
              <button className="dh-btn" onClick={randomDate}>
                Take me somewhere
              </button>
            </div>

            <div className="dh-card">
              <div className="dh-eyebrow">Or name the day</div>
              <input
                type="date"
                className="dh-input mt-4 w-full"
                onChange={onDateInput}
                value={`${pad(Math.max(year, 0))}-${pad(month + 1)}-${pad(day)}`}
                max={`${TODAY.y}-${pad(TODAY.m + 1)}-${pad(TODAY.d)}`}
                aria-label="Choose a date"
              />
              <p className="mt-3" style={{ fontSize: "0.78rem", color: C.faint }}>
                Anything up to today. Tomorrow hasn't happened yet.
              </p>
              {!onToday && (
                <button
                  className="dh-link mt-4 dh-fade"
                  onClick={() => goTo(TODAY.m, TODAY.d, TODAY.y)}
                >
                  Back to today
                </button>
              )}
            </div>
          </div>
        </section>

        {/* letters */}
        <section className="pb-12">
          <Signup teacherOn={teacherOn} cfg={cfg} />
        </section>

        <footer
          className="flex flex-wrap justify-between gap-3 pt-2"
          style={{ fontSize: "0.72rem", color: C.faint }}
        >
          <span>Daily History · {TODAY.y}</span>
          <span style={{ maxWidth: "50ch" }}>
            {data && data.source === "wikipedia"
              ? "Events come from Wikipedia; the summaries and questions are written by an AI model."
              : "Entries are written by an AI model — check them before they reach a classroom."}
          </span>
        </footer>
      </div>
    </div>
  );
}
