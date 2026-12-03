-- Announcements: one push to everyone with alerts on, sent from /admin/announce (a new feature, a moment in
-- the year). Written and read only by the service role, through admin server actions.
create table public.announcements (
  id bigint generated always as identity primary key,
  title text not null,
  body text not null,
  url text not null,
  image text,
  sent_by uuid references public.profiles(id) on delete set null,
  people int not null default 0,
  sent int not null default 0,
  failed int not null default 0,
  created_at timestamptz not null default now()
);

alter table public.announcements enable row level security;
revoke all on public.announcements from anon, authenticated;
grant all on public.announcements to service_role;

-- New signals in ui_events (signed-in people only; the admin pages show totals, never who looked at what):
--   announce_open  tapped an announcement (the service worker posts to /api/announce/open)
--   explore_open   opened any Explore page, once per browser session
--   idea_view      opened an idea's page, once per idea per browser session
alter table public.ui_events drop constraint ui_events_name_check;
alter table public.ui_events add constraint ui_events_name_check
  check (name in ('avatar_tap', 'announce_open', 'explore_open', 'idea_view'));
alter table public.ui_events add column announcement_id bigint references public.announcements(id) on delete cascade;
alter table public.ui_events add column idea_id text check (char_length(idea_id) <= 80);
create index ui_events_announcement_idx on public.ui_events(announcement_id) where announcement_id is not null;

grant insert (name, pact_id, target_user, announcement_id, idea_id) on public.ui_events to authenticated;
