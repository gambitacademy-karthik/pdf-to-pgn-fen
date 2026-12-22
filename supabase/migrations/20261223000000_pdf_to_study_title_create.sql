-- PDF to PGN/FEN uploader: create a new Studies chapter/title from the PGN Compiler.
--
-- The PGN Compiler's chapter dropdown reads public.studies titles live for the
-- chosen study level. This function lets the uploader register a new title
-- immediately (before any positions are uploaded). The row starts with an empty
-- pgn_text so the Student Portal shows it as an empty chapter until positions
-- are appended by portal_pdf_save_study.
--
-- Apply once in Supabase -> SQL Editor (or with `supabase db push`).

create or replace function public.portal_pdf_create_study_title(
  p_level integer,
  p_title text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_level integer := greatest(1, least(3, coalesce(p_level, 1)));
  v_category text := 'Studies/Level ' || greatest(1, least(3, coalesce(p_level, 1)))::text;
  v_title text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  v_id uuid;
  v_existing_title text;
  v_chapter integer;
begin
  if v_title = '' then
    raise exception 'study title is required';
  end if;
  if length(v_title) > 120 then
    raise exception 'study title must be 120 characters or fewer';
  end if;
  if left(v_title, 2) = '__' or upper(v_title) = 'CURRICULUM_TOPIC_ORDER' then
    raise exception 'study title is reserved';
  end if;

  select s.id, btrim(s.title)
    into v_id, v_existing_title
  from public.studies s
  where s.category = v_category
    and lower(btrim(s.title)) = lower(v_title)
  order by s.created_at asc
  limit 1
  for update;

  if v_id is not null then
    return jsonb_build_object(
      'action', 'exists',
      'id', v_id,
      'title', v_existing_title,
      'category', v_category,
      'level', v_level
    );
  end if;

  select greatest(coalesce(max(s.chapter_number), 0), count(*)) + 1
    into v_chapter
  from public.studies s
  where s.category = v_category
    and btrim(coalesce(s.title, '')) <> ''
    and left(btrim(s.title), 2) <> '__'
    and s.title <> 'CURRICULUM_TOPIC_ORDER';

  insert into public.studies (title, pgn_text, category, chapter_number)
  values (v_title, '', v_category, v_chapter)
  returning id into v_id;

  return jsonb_build_object(
    'action', 'created',
    'id', v_id,
    'title', v_title,
    'category', v_category,
    'level', v_level,
    'chapter_number', v_chapter
  );
end;
$$;

revoke all on function public.portal_pdf_create_study_title(integer, text) from public;
grant execute on function public.portal_pdf_create_study_title(integer, text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
