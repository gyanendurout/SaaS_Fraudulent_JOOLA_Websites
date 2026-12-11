# Project status and handoff

**Last updated:** 2026-12-11 · **Owner:** Gyanendu Rout (grout@joola.com)

Read this first in a new session. The code explains *how* the system works; this
file records *where things stand*, what is blocked, and the standing decisions
that are not visible from the code.

---

## Standing instructions — read before acting

These are live constraints from the project owner, not historical notes.

1. **Nothing is sent to anyone.** No abuse reports, no registrar complaints, no
   emails, no Safe Browsing submissions. Everything produced so far is a
   **draft for internal review only**. Do not send, file, or submit anything
   without an explicit new instruction.
2. **`docs/EMAIL-...md` is a draft.** Status line says `DRAFT. NOT SENT.` Keep
   it that way.
3. **`docs/TAKEDOWN-01-cloudflare-cluster.md` is ON HOLD — NOT TO BE FILED.**
   The Cloudflare route was explicitly deprioritised: "just report it".
4. **Do not report Group B domains as fraudulent** until they are checked
   against JOOLA's authorised distributor list. See the caveat below — this is a
   commercial and legal risk, not a technical one.

---

## Where everything lives

| Thing | Location |
|---|---|
| App (production) | https://saas-fraudulent-joola-websites.vercel.app |
| Repository | https://github.com/gyanendurout/SaaS_Fraudulent_JOOLA_Websites — **public** |
| Vercel project | `gyan-joola/saas-fraudulent-joola-websites` (git-connected, auto-deploys from `main`) |
| Database | Supabase project `vbyaqzkagzhatdqitfko`, tables prefixed `bp_*` in `public` |
| Local secrets | `.env.local` — gitignored, exists nowhere else in the repo. Never commit it. |
| Daily scan | `.github/workflows/weekly-scan.yml` — daily 08:00 IST (file name kept for run history) |
| Scan reports | `docs/scans/SCAN-<date>.md` — **gitignored**; CI keeps 90-day artefacts |
| Durable scan history | `bp_discovery_runs` in Supabase (run id, counts, per-run stats) |
| Brand monitoring | `/monitoring` in the app; tables `bp_monitor_*` and `bp_mention*`; pull schedule `.github/workflows/brand-monitor.yml` (every 3 hours, needs no secrets) |

The Supabase project is shared with the JOOLA Pulse product-intel schema
(`brands`, `products`, `sites`, `crawl_runs`). Do not assume it is empty; the
`bp_` prefix exists to avoid collisions.

---

## Open items

### Blocked on the owner — cannot be done from a session

| # | Item | Why it is blocked |
|---|---|---|
| 1 | **Add repo secrets** `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SECRET_KEY` (Settings → Secrets and variables → Actions) | PAT returns `HTTP 403` on the secrets API. **Until done, the daily scan fires and fails at the first database read.** |
| 2 | **Rotate `SUPABASE_SECRET_KEY`** | It was transmitted over chat. **Rotate before item 1**, then set the new value — rotating afterwards breaks the scheduled run. |
| 3 | **Make the repository private** | PAT lacks `Administration: write`. Repo Settings → Danger Zone. The app is also publicly reachable with no auth. |
| 4 | **Verify Group B against the authorised distributor list** | Only JOOLA's distributor records can settle it; registry and hosting data cannot. |
| 5 | **Trademark registration numbers + who signs** | Needed before any complaint could be filed. JOOLA legal. |
| 6 | **Add `ANTHROPIC_API_KEY` to the Vercel project** | It exists only in the local `.env.local`. Without it the deployed app saves mentions as "Unclassified". |
| 7 | **Check flagged sites against JOOLA's partner records before acting on them** | The AI flags any unlisted site with JOOLA in its domain. Some will be licensed partners (camps, regional retailers). Same caveat as Group B. Add confirmed partners to the safe list. |

### Not started, deliberately

- **Crawl4AI Python service** — never begun.
- **Claude LLM risk-scoring layer** — code path exists behind `ANTHROPIC_API_KEY`
  but is **untested**. Deterministic scoring is what actually runs.
- **Direct CT log tailing** — viable but real infrastructure work; see README.
- **Public-deployment hardening** — SSRF guard (reject private/loopback IPs
  *after* resolution), Turnstile on the scan form, per-IP rate limiting. These
  matter more now that the deployment is public and unauthenticated.

---

## What the investigation found

An **11-domain coordinated campaign**, of which only 3 were known internally.
Every live member runs WordPress + WooCommerce + **Elementor 3.35.6** — the same
point release — with a 57/50/30% discount ladder FX-converted from one USD price
list. Ten registered in a four-day burst (20–23 Jul 2026) across four CN/HK
registrars, all behind Cloudflare.

`joola-singapore.com` was suspended in late Aug; **`joolasg.com` was registered
27 Aug with the identical build** — per-domain takedown has already been shown
insufficient, which is why the tool models campaigns rather than domains.

Scope is not APAC-only: `joolauk.com` (earliest) and `joolafrance.com`.

### The Group A / Group B split — important

Of 19 domains reported as "100% fraudulent", only **11 match the campaign
fingerprint**. The other 8 do not: different registrars, platforms, and
registration dates spanning two years, with no shared build.

Three present as **named regional retailers, not as JOOLA**:

- `joolaphilippines.com` / `joolaph.com` — trade as "PickleballPH", GoDaddy,
  Shopify, registered Sep 2024.
- `joolaindia.com` — trades as "Sports Next Door", Hostinger, Jul 2025.

An authorised distributor and an unauthorised reseller look identical from
registry data. Reporting a contracted partner as fraudulent risks the commercial
relationship and creates legal exposure. **This caveat was raised and is
unresolved.** Full detail: `docs/DOMAIN-PROFILE-2026-09-14.md`.

---

## Brand monitoring (added 2026-12-11)

Built on branch `feat/brand-monitoring` from the requirement "JOOLA Brand
Monitoring – Phase 1". How it works is in the README; this section records the
decisions and the gaps.

### Owner decisions that differ from the requirement document

- **No login.** Deferred by the owner.
- **No write passcode.** Offered on 2026-12-11 after a security review flagged
  the open write forms; the owner chose "No passcode for now". Consequence:
  **anyone with the URL can** add or pause keywords, attach their own Google
  Alerts feed, edit the safe list (which silences alerts for a domain), change
  review statuses, and mark a site "Confirmed infringement", which adds it to
  `bp_domains` as a suspect. The CSV export and reviewer notes are readable by
  anyone. The single place to add a check is `src/app/monitoring/actions.ts`.
  The security review (2026-12-11) spelled out one consequence: a stranger can
  paste a Google Alert of their own and fill the list with links they chose,
  which also uses up the daily AI allowance (capped at 300 calls). The cheapest
  fix short of a login is to accept feed links from JOOLA's own Google account
  only — the first number in every feed link is the account id. Not built.
- **No email.** The daily summary email (R7) is not built. Results show on the
  website only. This also keeps standing instruction 1 intact.
- **Pull on page visit plus a 3-hourly background job.**

### Rules that must not be loosened

- A reviewer's "Confirmed infringement" creates a `suspect` domain, **never**
  `confirmed_fraud`. That label is reserved for transactional evidence and
  changes takedown-pack wording (bug class 5).
- The safe list is applied in code before any AI call. Do not move it into the
  prompt. Adding or removing a safe-list domain also re-scores the mentions
  already stored for it (`addSafeDomain` / `removeSafeDomain`).
- A site with the brand in its domain name that is not on the safe list is
  never scored below medium, whatever the AI answers (`withBrandDomainFloor`).
  The page text is written by the site being judged and can try to talk the
  model down; this floor is what stops that.
- Feed links are limited to `https://www.google.com/alerts/feeds/<id>/<id>` and
  redirects are refused. This is the only thing standing between a public form
  and server-side requests to arbitrary hosts.
- `bp_monitor_*` and `bp_mention*` have RLS on and **zero** anon policies.
  `verify-db.mjs` asserts both for all seven private tables.

### What was verified, and what was not

- Verified live on 2026-12-11: the migration is applied; the feed parser read
  20 of 20 entries from a public Google Alerts feed; one real Claude call
  returned a valid classification; the refresh endpoint ran against the real
  database and refused a second run in the same 15-minute slot; adding and
  removing a safe-list domain re-scored temporary test mentions correctly (the
  test rows were deleted).
- The owner created the 11 Google Alerts on 2026-12-11 and their feed links are
  saved against the keywords. Each link was checked against Google: the feed
  title matches its keyword. The first real pulls read 11 feeds with no
  failures and stored 51 mentions; Claude scored them with no failed calls.
- The owner approved pushing and merging to `main` on 2026-12-11.
- A pull scores at most 20 mentions and stops at a 25-second limit, so a large
  first batch takes several pulls (one per 15 minutes) to score fully.

### Known limitations

- Mentions whose hostname contains an underscore are skipped.
- Two runs can overlap for a moment at a 15-minute slot boundary.
- The daily AI cap counts successful calls only, and a long `retry-after` from
  the API could push one pull past the 60-second function limit.
- A status change and its history row are two writes, not one transaction.
- Forms lose what was typed when the server rejects the input. Removing a
  safe-list entry has no confirmation step.
- A promoted domain is stored as live without being probed, and shows the
  existing "Low risk" verdict until the next sweep scores it.
- Feed links ending in `?output=atom` are rejected; paste the plain link.
- The CSV export stops at 5,000 rows without saying so.
- If a pull is killed mid-way, its row stays "running" and the page still shows
  it as the last check. The 15-minute limit is unaffected.
- Adding a safe-list domain and re-scoring its mentions are two writes. If the
  second fails the form reports an error; remove the domain and add it again.
- Country suffixes are recognised by shape (`com.cn`, `co.za`), not from the
  full public suffix list, so an unusual one can still group several sites
  under one name.

### Pre-existing defects found, not fixed (outside this request)

- `e2e/audit.spec.ts` "every aria-controls points at an element that exists"
  fails on desktop and mobile. Cause: `src/components/info-tip.tsx` sets
  `aria-controls` to a panel that is only rendered while open. It fails the
  same way on `main`.
- `npm run lint` has no ESLint configuration and cannot run.
- `npm run test:coverage` double-counts files when the shell's working
  directory uses a lowercase drive letter (`c:\`). Run it from `C:\`.

---

## Things already proven dead — do not rebuild

Each was measured, not assumed. Re-attempting them wastes a session.

- **crt.sh cannot do substring discovery.** `ILIKE '%joola%'` times out at 110s+;
  FTS returns **0 rows** for bare labels because the index tokenises whole domain
  labels. Useful only to verify a domain you already know.
- **CertStream's public feed is dead.** Connects, then delivers zero messages.
  Building on it yields the worst failure mode available: monitoring that looks
  healthy and never fires.
- **Web search is useless for new domains** — indexing lag is days to weeks.

DNS permutation sweeping is the primary channel and found all 11.

---

## Bug classes this codebase has already been bitten by

Guard against regressions in these specific ways:

1. **Timezone date shift** — `DATE` parsed into local midnight turned
   `2026-07-20` into `2026-07-19` in IST. Dates go into legal complaints. Use
   `isoDay()` (`src/lib/dates.ts`); never round-trip an evidence date through
   `Date`. Scripts set `pg.types.setTypeParser(1082, v => v)`.
2. **Substring matching** — `html.includes('cod')` matched "code"; `'vat'`
   matched inside "private". Word-boundary matching is a tested requirement.
3. **Fabricated dates** — `first_seen_at` was not selected from the database and
   was filled with the snapshot time, so every domain claimed to be found today.
4. **Stale test server** — Playwright reused whatever sat on `:3000` and graded
   the wrong build, reporting 31 failures against code that no longer existed.
   `reuseExistingServer` is off; keep it off.
5. **Overclaiming** — `generateTakedownPack()` only uses confirmed-fraud language
   where transactional evidence exists. It is unit-tested. Do not loosen it.

---

## Verification commands

```bash
node scripts/verify-db.mjs              # row counts, views, RLS assertions
node scripts/discover.mjs --dry-run     # full sweep + report, writes no DB rows
npm test                                # 351 unit tests
npm run build && npx playwright test    # 136 E2E, desktop + mobile; 2 known failures (see Brand monitoring)
```

`bp_takedown_actions` must have **zero** anon policies — response strategy must
not be readable by the people being reported. `verify-db.mjs` asserts this and
fails if it regresses.
