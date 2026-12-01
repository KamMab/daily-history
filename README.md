# Daily History

An almanac of days. Pick any past date and see what happened on it, expand to the
rest of that calendar day's history, spin to a random date, or switch on teacher
mode to filter everything to a course, region, and era.

---

## Deploy in about fifteen minutes

### 1. Get an API key

Sign up at [console.anthropic.com](https://console.anthropic.com), create a key,
and add a small amount of credit. Keep the key somewhere safe — it is the one
secret here that costs money if it leaks.

### 2. Push this to GitHub

```bash
cd daily-history
git init
git add .
git commit -m "Daily History"
gh repo create daily-history --private --source=. --push
```

(Or make an empty repo on github.com and follow the push instructions it gives you.)

### 3. Deploy on Vercel

1. [vercel.com](https://vercel.com) → **Add New → Project** → import the repo
2. Vercel detects Next.js on its own; don't change the build settings
3. Before deploying, open **Environment Variables** and add:

   | Name | Value |
   |---|---|
   | `ANTHROPIC_API_KEY` | your key from step 1 |

4. **Deploy**

That's a working site. Everything below is optional but worth doing.

### 4. Point your domain at it

Vercel project → **Settings → Domains** → add your domain. It'll show you the
DNS records to set at your registrar. Propagation is usually minutes.

---

## Add the shared cache (do this before you get traffic)

Without it, every visitor's every date is a fresh API call. With it, each date is
generated **once, ever**, and everyone after gets it instantly and for free.

1. Create a free database at [upstash.com](https://upstash.com) (Redis)
2. Copy the REST URL and token
3. Add to Vercel env vars: `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
4. Redeploy

This is also where the email list lives, so you need it before letters work.

---

## Turn on the letters

The signup form saves addresses as soon as Upstash is connected. Sending needs a
mail provider:

1. Sign up at [resend.com](https://resend.com), verify your domain, create a key
2. Add env vars: `RESEND_API_KEY`, `MAIL_FROM`, `CRON_SECRET` (any long random
   string), `SITE_URL`
3. `vercel.json` already schedules the three sends — daily at 12:00 UTC, weekly
   Sundays, monthly on the 1st. Cron runs automatically once deployed.

Test a send without waiting for the schedule:

```bash
curl -H "Authorization: Bearer YOUR_CRON_SECRET" \
  "https://yourdomain.com/api/cron/send?cadence=daily"
```

Swapping providers (Buttondown, ConvertKit, Mailchimp) only means rewriting the
two functions in `lib/mail.js`. Check the provider's current docs for the request
shape — these APIs change.

---

## What costs money

Only the Anthropic calls, and only on a cache miss. Each date is roughly a
thousand output tokens, so fractions of a cent — but a bored visitor hammering
random dates adds up. Two guards are already in place:

- **Per-IP rate limiting** in `lib/cache.js` (40 requests / 10 min)
- **Permanent caching** of every generated day

Set a spend limit in the Anthropic console too. That's the real backstop.

---

## Known limits

**No sources.** Entries are generated from the model's training data with no
citations. The footer says so, and that disclaimer should stay.

**No recent events.** The model's knowledge stops at its training cutoff, so the
last few months come back empty. The honest fix is to retrieve rather than
recall — either add the `web_search` tool to the request body in
`app/api/day/route.js`, or pull from Wikipedia's On This Day API and use the
model only to filter and write discussion questions. Both would also give you
real source links to display.

**Model names change.** `CLAUDE_MODEL` defaults to `claude-sonnet-5`. If a call
fails with a model error, check [docs.claude.com](https://docs.claude.com) for
current names and set the env var.

---

## Local development

```bash
npm install
cp .env.example .env.local   # fill in ANTHROPIC_API_KEY at minimum
npm run dev
```

Open http://localhost:3000

If `npm install` fails because these package versions have aged out, scaffold a
fresh project with `npx create-next-app@latest` (JavaScript, App Router,
Tailwind) and copy `app/`, `components/`, `lib/`, `vercel.json`, and
`jsconfig.json` into it.

---

## Layout

```
app/
  page.jsx              mounts the UI
  layout.jsx            page shell, metadata
  api/day/route.js      builds the prompt, calls Claude, caches — holds the key
  api/subscribe/route.js  validates and stores signups
  api/cron/send/route.js  assembles and sends the letters
components/
  DailyHistory.jsx      the whole interface
lib/
  prompt.js             the instruction sent to Claude
  cache.js              Redis-or-memory cache, rate limiter
  mail.js               subscriber list, delivery
```
