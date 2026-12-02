-- =============================================================================
-- BenchBridge — 0009: fix permission check in assign_unclaimed() for blocked users
-- (NULL role made the check pass). Run in the Supabase SQL editor.
-- =============================================================================

create or replace function public.assign_unclaimed(p_candidate uuid, p_owner uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  -- coalesce: a blocked user has auth_role() = NULL, and NOT (false OR NULL) is NULL (= skip!)
  if not coalesce(public.auth_is_manager() or public.auth_role() = 'admin', false) then
    raise exception 'Only bench sales managers and admins can assign candidates' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.profiles where id = p_owner and role in ('recruiter', 'manager') and status = 'active'
  ) then
    raise exception 'Assignee must be an active recruiter or manager';
  end if;

  update public.candidates
     set owner_id = p_owner, claimed_at = now()
   where id = p_candidate and owner_id is null;
  if not found then
    return false;
  end if;

  insert into public.ownership_history (candidate_id, from_owner, to_owner, changed_by, reason)
  values (p_candidate, null, p_owner, v_me, case when p_owner = v_me then 'claimed' else 'assigned' end);
  insert into public.activity_log (actor_id, action, entity_type, entity_id, details)
  values (v_me, case when p_owner = v_me then 'candidate.claimed' else 'candidate.assigned' end,
          'candidate', p_candidate, jsonb_build_object('to', p_owner));
  return true;
end;
$$;
revoke all on function public.assign_unclaimed(uuid, uuid) from public, anon;
grant execute on function public.assign_unclaimed(uuid, uuid) to authenticated;
