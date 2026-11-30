-- UNAPPLIED (Nov 30 2026, Grant 4:21 PM ET). Not in supabase/migrations, so the Supabase CLI will not push it.
-- Needs Jim's yes before anyone applies it. Revert: 20261130213000_protocol_session_logged_once.revert.sql (same folder).
--
-- 'protocol_session_logged' once per user per day. The event is written only by trigger zz_pe_protocol_session
-- (AFTER INSERT ON protocol_sessions -> tg_pe_protocol_session -> log_product_event). Unchecking a movement on a done
-- day deletes the day row (kept on purpose), so finishing the day again re-inserts it and logged a second event.
--
-- 1) The trigger skips the event when one already exists for this user and session_date.
-- 2) A partial unique index makes it impossible either way (trigger race, or a web client insert through RLS).
--    log_product_event already catches every error and only raises a WARNING, so a duplicate never blocks the
--    protocol_sessions insert. Checked live (read-only, 4:25 PM ET Nov 30): 25 events, 0 duplicate (user, session_date)
--    groups, so the index builds without touching data.

create or replace function public.tg_pe_protocol_session()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not exists (
    select 1 from public.product_events e
    where e.user_id = new.user_id
      and e.event = 'protocol_session_logged'
      and e.props ->> 'session_date' = new.session_date::text
  ) then
    perform public.log_product_event(new.user_id, 'protocol_session_logged',
      jsonb_build_object('session_date', new.session_date, 'protocol_day', new.protocol_day), new.sport);
  end if;
  return new;
end; $function$;

create unique index if not exists product_events_session_logged_once_uidx
  on public.product_events (user_id, (props ->> 'session_date'))
  where event = 'protocol_session_logged' and user_id is not null;
