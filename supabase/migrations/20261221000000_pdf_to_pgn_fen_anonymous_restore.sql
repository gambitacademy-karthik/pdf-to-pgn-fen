-- PDF to PGN/FEN admin uploader (anonymous / no sign-in)
--
-- The uploader is used by a single administrator without signing in, as in
-- 20261219220000_pdf_to_pgn_fen_anonymous_import.sql.
--
-- This file disables the staff gate introduced in
-- 20261220000000_pdf_to_pgn_fen_staff_import.sql (portal_pdf_require_staff
-- becomes a no-op) and re-grants EXECUTE on the portal_pdf_* RPCs to anon,
-- while keeping the current function bodies unchanged.
--
-- Apply once in Supabase -> SQL Editor (or with `supabase db push`).

create or replace function public.portal_pdf_require_staff()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  -- Anonymous uploader enabled: no staff check.
  return;
end;
$$;

revoke all on function public.portal_pdf_require_staff() from public, anon;
grant execute on function public.portal_pdf_require_staff() to authenticated, service_role;

revoke all on function public.portal_pdf_puzzle_categories() from public;
revoke all on function public.portal_pdf_training_types() from public;
revoke all on function public.portal_pdf_study_titles(integer) from public;
revoke all on function public.portal_pdf_study_target(integer, text) from public;
revoke all on function public.portal_pdf_import_puzzle(text, text, text) from public;
revoke all on function public.portal_pdf_save_study(integer, text, text, text) from public;
revoke all on function public.portal_pdf_import_training(text, text, jsonb) from public;

grant execute on function public.portal_pdf_puzzle_categories() to anon, authenticated;
grant execute on function public.portal_pdf_training_types() to anon, authenticated;
grant execute on function public.portal_pdf_study_titles(integer) to anon, authenticated;
grant execute on function public.portal_pdf_study_target(integer, text) to anon, authenticated;
grant execute on function public.portal_pdf_import_puzzle(text, text, text) to anon, authenticated;
grant execute on function public.portal_pdf_save_study(integer, text, text, text) to anon, authenticated;
grant execute on function public.portal_pdf_import_training(text, text, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
