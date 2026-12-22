-- ============================================================
-- Trust hotfix 1 of 5. Approved and applied 22 Dec 2026.
-- Safe on its own, before or after the code.
-- ============================================================
-- Three one-off setup functions were used to load the directory in October.
-- Nothing in the site calls them. This limits them to the service role, like
-- the other import functions. It changes no rows and no function bodies.
--
-- Rollback (not recommended):
--   grant execute on function <name> to authenticated;
-- ============================================================

revoke execute on function public._seed_verified_regional_vendor(
  text, text, text, text, text, text, text, text, text, text[], text[], text
) from public, anon, authenticated;
revoke execute on function public.run_populate_empty_categories() from public, anon, authenticated;
revoke execute on function public.run_seo_hygiene_backfill() from public, anon, authenticated;

grant execute on function public._seed_verified_regional_vendor(
  text, text, text, text, text, text, text, text, text, text[], text[], text
) to service_role;
grant execute on function public.run_populate_empty_categories() to service_role;
grant execute on function public.run_seo_hygiene_backfill() to service_role;

-- Prove it, or fail the whole migration.
do $verify$
declare
  v_open int;
begin
  select count(*) into v_open
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in (
       '_seed_verified_regional_vendor',
       'run_populate_empty_categories',
       'run_seo_hygiene_backfill'
     )
     and (
       has_function_privilege('anon', p.oid, 'EXECUTE')
       or has_function_privilege('authenticated', p.oid, 'EXECUTE')
     );
  if v_open > 0 then
    raise exception 'setup tools: % function(s) still open', v_open;
  end if;
end;
$verify$;
