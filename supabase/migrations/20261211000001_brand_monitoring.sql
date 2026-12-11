-- 20261211000001_brand_monitoring.sql
-- Brand monitoring: Google Alerts mentions, AI classification, reviewer triage.
--
-- Same conventions as 20260914000001: bp_ prefix inside public, uuid PKs,
-- timestamptz, text + check instead of enums.
--
-- RLS: enabled on every table with NO anon policy. Pages read through the
-- server with the secret key. Reviewer notes and the keyword list must not be
-- readable with the world-visible publishable key.

begin;

create table if not exists public.bp_monitor_keywords (
  id               uuid primary key default gen_random_uuid(),
  term             text not null check (char_length(term) between 2 and 80),
  kind             text not null check (kind in ('brand','product','misspelling','risk_phrase')),
  -- Only Google Alerts feeds. The app validates too; this is the backstop that
  -- stops the fetcher being pointed at any other host.
  rss_url          text check (rss_url is null
                     or rss_url ~ '^https://(www\.)?google\.com/alerts/feeds/[0-9]+/[0-9]+$'),
  is_active        boolean not null default true,
  last_fetched_at  timestamptz,
  last_fetch_ok    boolean,
  last_fetch_error text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create unique index if not exists bp_monitor_keywords_term_key
  on public.bp_monitor_keywords (lower(term));

drop trigger if exists bp_monitor_keywords_touch on public.bp_monitor_keywords;
create trigger bp_monitor_keywords_touch before update on public.bp_monitor_keywords
  for each row execute function public.bp_touch_updated_at();


create table if not exists public.bp_monitor_safe_domains (
  id          uuid primary key default gen_random_uuid(),
  domain      text not null unique check (domain = lower(domain)
                                          and domain ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$'),
  kind        text not null check (kind in ('official','authorized_reseller')),
  note        text,
  created_at  timestamptz not null default now()
);

comment on table public.bp_monitor_safe_domains is
  'Official JOOLA sites and authorised resellers. A mention on one of these hosts (or a subdomain) is never scored as risky.';


create table if not exists public.bp_mentions (
  id                  uuid primary key default gen_random_uuid(),
  url                 text not null,
  url_hash            text not null unique,
  domain              text not null,
  hostname            text not null,
  title               text not null default '',
  snippet             text not null default '',
  published_at        timestamptz,
  first_seen_at       timestamptz not null default now(),
  ai_status           text not null default 'pending'
                        check (ai_status in ('pending','classified','failed')),
  ai_attempts         integer not null default 0,
  category            text check (category in (
                        'official','authorized_reseller','news_review','discussion',
                        'counterfeit_seller','lookalike_site','trademark_misuse','unrelated')),
  risk_score          integer check (risk_score between 0 and 100),
  risk_level          text check (risk_level in ('low','medium','high')),
  reasons             jsonb not null default '[]'::jsonb,
  ai_model            text,
  classified_at       timestamptz,
  safe_listed         boolean not null default false,
  status              text not null default 'new' check (status in (
                        'new','in_review','confirmed_infringement',
                        'false_positive','ignored','resolved')),
  reviewer_note       text,
  status_changed_at   timestamptz,
  promoted_domain_id  uuid references public.bp_domains(id) on delete set null
);

comment on column public.bp_mentions.url_hash is 'sha256 of the normalised URL. Unique: the same URL is stored once.';
comment on column public.bp_mentions.published_at is 'From the feed. NULL when the feed gave none - never filled with the fetch time.';
comment on column public.bp_mentions.first_seen_at is 'When this app first saw the mention. Distinct from published_at.';

create index if not exists bp_mentions_rank_idx   on public.bp_mentions (risk_score desc nulls last, first_seen_at desc);
create index if not exists bp_mentions_status_idx on public.bp_mentions (status);
create index if not exists bp_mentions_level_idx  on public.bp_mentions (risk_level);
create index if not exists bp_mentions_domain_idx on public.bp_mentions (domain);
create index if not exists bp_mentions_ai_idx     on public.bp_mentions (ai_status) where ai_status <> 'classified';


create table if not exists public.bp_mention_keywords (
  mention_id  uuid not null references public.bp_mentions(id) on delete cascade,
  keyword_id  uuid not null references public.bp_monitor_keywords(id) on delete cascade,
  primary key (mention_id, keyword_id)
);

create index if not exists bp_mention_keywords_keyword_idx on public.bp_mention_keywords (keyword_id);


-- Append-only. With no login, this log is the only record of who-changed-what-when.
create table if not exists public.bp_mention_events (
  id           uuid primary key default gen_random_uuid(),
  mention_id   uuid not null references public.bp_mentions(id) on delete cascade,
  from_status  text,
  to_status    text not null,
  note         text,
  created_at   timestamptz not null default now()
);

create index if not exists bp_mention_events_mention_idx on public.bp_mention_events (mention_id, created_at desc);


create table if not exists public.bp_monitor_runs (
  id               uuid primary key default gen_random_uuid(),
  trigger          text not null check (trigger in ('visit','schedule')),
  status           text not null default 'running' check (status in ('running','done','partial','failed')),
  feeds_total      integer not null default 0,
  feeds_failed     integer not null default 0,
  items_seen       integer not null default 0,
  mentions_new     integer not null default 0,
  classified       integer not null default 0,
  classify_failed  integer not null default 0,
  error_message    text,
  started_at       timestamptz not null default now(),
  finished_at      timestamptz,
  -- floor(started_at_ms / min_interval_ms): one run per slot, enforced below
  slot             bigint not null
);

create index if not exists bp_monitor_runs_started_idx on public.bp_monitor_runs (started_at desc);
create unique index if not exists bp_monitor_runs_slot_key on public.bp_monitor_runs (slot);


-- ---------------------------------------------------------------------------
-- Seed data (idempotent)
-- ---------------------------------------------------------------------------
insert into public.bp_monitor_keywords (term, kind) values
  ('JOOLA',                  'brand'),
  ('"JOOLA pickleball"',     'product'),
  ('"JOOLA paddle"',         'product'),
  ('"JOOLA table tennis"',   'product'),
  ('"JOOLA replica"',        'risk_phrase'),
  ('"JOOLA cheap"',          'risk_phrase'),
  ('"JOOLA wholesale"',      'risk_phrase'),
  ('"JOOLA outlet"',         'risk_phrase'),
  ('JOLA',                   'misspelling'),
  ('JOOLLA',                 'misspelling'),
  ('JO0LA',                  'misspelling')
on conflict do nothing;

-- Mirrors KNOWN_LEGITIMATE in src/data/repository.ts.
insert into public.bp_monitor_safe_domains (domain, kind, note) values
  ('joola.com',    'official', 'Seeded from the verified JOOLA estate'),
  ('joolausa.com', 'official', 'Seeded from the verified JOOLA estate'),
  ('joola.de',     'official', 'Seeded from the verified JOOLA estate'),
  ('joola.ca',     'official', 'Seeded from the verified JOOLA estate'),
  ('joola.com.au', 'official', 'Seeded from the verified JOOLA estate'),
  ('joola.in',     'official', 'Seeded from the verified JOOLA estate'),
  ('joola.com.br', 'official', 'Seeded from the verified JOOLA estate'),
  ('joola.co.jp',  'official', 'Seeded from the verified JOOLA estate'),
  ('joola.tw',     'official', 'Seeded from the verified JOOLA estate')
on conflict do nothing;


-- ---------------------------------------------------------------------------
-- Row Level Security: enabled, deliberately no policies.
-- ---------------------------------------------------------------------------
alter table public.bp_monitor_keywords     enable row level security;
alter table public.bp_monitor_safe_domains enable row level security;
alter table public.bp_mentions             enable row level security;
alter table public.bp_mention_keywords     enable row level security;
alter table public.bp_mention_events       enable row level security;
alter table public.bp_monitor_runs         enable row level security;

-- PostgREST caches the schema; the keyword filter needs the new foreign keys.
notify pgrst, 'reload schema';

commit;
