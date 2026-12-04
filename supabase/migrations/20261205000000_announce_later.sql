-- Announcements can be scheduled: the hourly cron sends any whose send_at has passed.
-- sent_at null = still waiting. The cron claims a row by setting sent_at (only where it's still null), so two
-- overlapping runs can't both send it. Rows already sent went out when they were made.
alter table public.announcements add column send_at timestamptz;
alter table public.announcements add column sent_at timestamptz;
update public.announcements set sent_at = created_at where sent_at is null;
create index announcements_due_idx on public.announcements(send_at) where sent_at is null;
