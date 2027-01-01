begin;

-- App administrators may delete only submissions they personally posted.
drop policy if exists contributor_or_admin_delete on public.submissions;
drop policy if exists otw_owner_delete on public.submissions;
create policy otw_owner_delete on public.submissions
  for delete to authenticated
  using (otw_private.active() and contributor_id = (select auth.uid()));

-- Ownership remains mandatory alongside any other permissive policies.
drop policy if exists otw_owner_delete_required on public.submissions;
create policy otw_owner_delete_required on public.submissions
  as restrictive for delete to authenticated
  using (otw_private.active() and contributor_id = (select auth.uid()));

commit;
