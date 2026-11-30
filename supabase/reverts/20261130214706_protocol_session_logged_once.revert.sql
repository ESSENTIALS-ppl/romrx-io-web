-- Manual revert for migration 20261130214706_protocol_session_logged_once (restores the definition backed up before apply, Nov 30 2026).
drop index if exists public.product_events_session_logged_once_uidx;

create or replace function public.tg_pe_protocol_session()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  perform public.log_product_event(new.user_id, 'protocol_session_logged',
    jsonb_build_object('session_date', new.session_date, 'protocol_day', new.protocol_day), new.sport);
  return new;
end; $function$;
