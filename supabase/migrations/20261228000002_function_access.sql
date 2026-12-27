-- Postgres lets everyone run a new function unless told otherwise, and the per-schema
-- default set in the first migration can't take that away. Close it properly, then
-- open only what the app calls. The helpers (has_plus, manages, require_user) are not
-- for the app: asking them about someone else would reveal who has Plus.

alter default privileges revoke execute on functions from public;
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.guest_ratings(),
  public.count_promotion(uuid, text),
  public.list_codes()
to anon, authenticated;

grant execute on function
  public.rank_bathroom(uuid, uuid, text, integer, text[], text[], text, text, uuid[]),
  public.unrank_bathroom(uuid),
  public.add_code(uuid, text),
  public.vote_code(uuid, boolean),
  public.set_plus_preview(boolean),
  public.set_code_opt_out(uuid, boolean),
  public.start_promotion(uuid, uuid, text, text, timestamptz),
  public.end_promotion(uuid),
  public.delete_account(),
  public.block_user(uuid),
  public.list_blocked(),
  public.report_content(text, uuid, text, text),
  public.list_reports(),
  public.resolve_report(text, uuid, text)
to authenticated;
