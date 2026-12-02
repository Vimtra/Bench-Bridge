-- =============================================================================
-- BenchBridge — Phases 6–8 support (notifications, reminders, admin settings)
--   * email_outbox: development "test inbox" (nothing is really sent yet)
--   * notes.notified_at: a reminder notifies its author once when due
--   * default settings: email templates
-- Run once in the Supabase SQL editor (role postgres, primary database).
-- =============================================================================

-- ---------- Email test inbox ----------------------------------------------------
create table public.email_outbox (
  id          uuid primary key default gen_random_uuid(),
  to_email    text not null,
  subject     text not null,
  body        text not null,
  user_id     uuid references public.profiles (id) on delete set null,
  sent_at     timestamptz,           -- set once a real provider delivers it
  created_at  timestamptz not null default now()
);
create index email_outbox_created_idx on public.email_outbox (created_at desc);
alter table public.email_outbox enable row level security;
revoke all on public.email_outbox from anon;
-- Only admins read it; rows are written with the secret key from server code.
create policy email_outbox_select on public.email_outbox for select to authenticated
  using ((select public.auth_role()) = 'admin');
revoke insert, update, delete on public.email_outbox from authenticated;

-- ---------- Reminders --------------------------------------------------------------
alter table public.notes add column notified_at timestamptz;
-- users may mark their notes done / reschedule, but notified_at is server-managed
revoke update on public.notes from authenticated;
grant update (body, remind_at, done) on public.notes to authenticated;

-- A rescheduled reminder should notify again.
create or replace function public.notes_reset_notified()
returns trigger language plpgsql as $$
begin
  if new.remind_at is distinct from old.remind_at then
    new.notified_at := null;
  end if;
  return new;
end;
$$;
create trigger t_notes_reset_notified before update on public.notes
  for each row execute function public.notes_reset_notified();

-- ---------- Notifications: users may delete their own -----------------------------
create policy notifications_delete on public.notifications for delete to authenticated
  using (user_id = auth.uid());
grant delete on public.notifications to authenticated;
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

-- ---------- Default settings ------------------------------------------------------
insert into public.settings (key, value) values
  ('rtr_email_template', to_jsonb(
    'Hi {{candidate_name}},' || chr(10) || chr(10) ||
    'Please authorize {{company}} to represent you for {{job_title}} at {{pay_rate}}/hr.' || chr(10) ||
    'Accept or decline here: {{link}}' || chr(10) || chr(10) ||
    'Thanks,' || chr(10) || '{{recruiter_name}}'::text)),
  ('vendor_email_template', to_jsonb(
    'Hi,' || chr(10) || chr(10) ||
    'Please find attached the resume of {{candidate_name}} for {{job_title}}.' || chr(10) || chr(10) ||
    'Summary: {{summary}}' || chr(10) ||
    'Skills: {{skills}}' || chr(10) ||
    'Experience: {{experience}} years' || chr(10) ||
    'Visa: {{visa}}' || chr(10) ||
    'Location: {{location}}' || chr(10) ||
    'Availability: {{availability}}' || chr(10) ||
    'Rate: {{bill_rate}}/hr' || chr(10) || chr(10) ||
    'Regards,' || chr(10) || '{{recruiter_name}}' || chr(10) || '{{company}}'::text))
on conflict (key) do nothing;
