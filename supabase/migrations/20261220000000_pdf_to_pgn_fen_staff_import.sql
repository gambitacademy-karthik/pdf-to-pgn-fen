-- PDF to PGN/FEN admin uploader (staff only)
--
-- The uploader is used by academy staff signed in with a staff Supabase Auth
-- account. Every SECURITY DEFINER function below verifies staff membership via
-- public.portal_is_staff() and is executable only by `authenticated`; anon has
-- no access. Direct table privileges and row-level security remain unchanged
-- for everyone else.
--
-- Applying this file also revokes the anon EXECUTE grants that an earlier
-- login-free version of this uploader introduced.
--
-- Apply once in Supabase -> SQL Editor (or with `supabase db push`).

create or replace function public.portal_pdf_require_staff()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.portal_is_staff() then
    raise exception 'Staff access required.' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.portal_pdf_require_staff() from public, anon;
grant execute on function public.portal_pdf_require_staff() to authenticated, service_role;

create or replace function public.portal_pdf_puzzle_categories()
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_categories text[];
begin
  perform public.portal_pdf_require_staff();

  select coalesce(
    array_agg(distinct btrim(category) order by btrim(category)),
    '{}'::text[]
  )
  into v_categories
  from public.puzzles
  where category is not null and btrim(category) <> '';

  return v_categories;
end;
$$;

create or replace function public.portal_pdf_training_types()
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_types text[];
begin
  perform public.portal_pdf_require_staff();

  select coalesce(array_agg(name order by ord nulls last, name), '{}'::text[])
  into v_types
  from (
    select btrim(name) as name, min(order_index) as ord
    from public.training_methods
    where name is not null and btrim(name) <> ''
    group by btrim(name)
  ) names;

  return v_types;
end;
$$;

create or replace function public.portal_pdf_study_titles(p_level integer)
returns table(title text, chapter_number integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.portal_pdf_require_staff();

  return query
  select btrim(s.title) as title, s.chapter_number
  from public.studies s
  where s.category = 'Studies/Level ' || greatest(1, least(3, coalesce(p_level, 1)))::text
    and btrim(coalesce(s.title, '')) <> ''
    and left(btrim(s.title), 2) <> '__'
    and s.title <> 'CURRICULUM_TOPIC_ORDER'
  order by s.chapter_number asc nulls last, s.created_at asc;
end;
$$;

create or replace function public.portal_pdf_study_target(p_level integer, p_title text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_target jsonb;
begin
  perform public.portal_pdf_require_staff();

  select jsonb_build_object(
    'id', s.id,
    'title', s.title,
    'pgn_text', coalesce(s.pgn_text, ''),
    'chapter_number', s.chapter_number,
    'tips', s.tips
  )
  into v_target
  from public.studies s
  where s.title = btrim(coalesce(p_title, ''))
    and s.category = 'Studies/Level ' || greatest(1, least(3, coalesce(p_level, 1)))::text
  order by s.created_at asc
  limit 1;

  return v_target;
end;
$$;

create or replace function public.portal_pdf_import_puzzle(
  p_title text,
  p_pgn text,
  p_category text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
  v_pgn text := btrim(coalesce(p_pgn, ''));
  v_category text := btrim(coalesce(p_category, ''));
  v_id uuid;
  v_existing text;
  v_count integer;
begin
  perform public.portal_pdf_require_staff();

  if v_title = '' then raise exception 'title is required'; end if;
  if v_pgn = '' then raise exception 'pgn_text is required'; end if;
  if v_category = '' then raise exception 'category is required'; end if;

  v_count := (length(v_pgn) - length(replace(v_pgn, '[Event "', ''))) / length('[Event "');

  select p.id, p.pgn_text
    into v_id, v_existing
  from public.puzzles p
  where lower(p.title) = lower(v_title)
    and lower(p.category) = lower(v_category)
  order by p.created_at asc
  limit 1
  for update;

  if v_id is not null then
    update public.puzzles
       set pgn_text = case
         when btrim(coalesce(v_existing, '')) = '' then v_pgn
         else btrim(v_existing) || E'\n\n' || v_pgn
       end
     where id = v_id;
    return jsonb_build_object(
      'action', 'appended',
      'id', v_id,
      'title', v_title,
      'category', v_category,
      'count', greatest(v_count, 1)
    );
  end if;

  insert into public.puzzles (title, pgn_text, category)
  values (v_title, v_pgn, v_category)
  returning id into v_id;

  return jsonb_build_object(
    'action', 'inserted',
    'id', v_id,
    'title', v_title,
    'category', v_category,
    'count', greatest(v_count, 1)
  );
end;
$$;

create or replace function public.portal_pdf_save_study(
  p_level integer,
  p_title text,
  p_pgn text,
  p_tips text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_category text := 'Studies/Level ' || greatest(1, least(3, coalesce(p_level, 1)))::text;
  v_title text := btrim(coalesce(p_title, ''));
  v_pgn text := btrim(coalesce(p_pgn, ''));
  v_tips text := nullif(btrim(coalesce(p_tips, '')), '');
  v_id uuid;
  v_existing text;
  v_chapter integer;
  v_count integer;
begin
  perform public.portal_pdf_require_staff();

  if v_title = '' then raise exception 'study title is required'; end if;
  if v_pgn = '' then raise exception 'study PGN is required'; end if;

  v_count := (length(v_pgn) - length(replace(v_pgn, '[FEN "', ''))) / length('[FEN "');
  if v_count < 1 then raise exception 'study PGN must contain at least one position'; end if;

  select s.id, s.pgn_text
    into v_id, v_existing
  from public.studies s
  where s.title = v_title
    and s.category = v_category
  order by s.created_at asc
  limit 1
  for update;

  if v_id is not null then
    update public.studies
       set pgn_text = case
             when btrim(coalesce(v_existing, '')) = '' then v_pgn
             else btrim(v_existing) || E'\n\n' || v_pgn
           end,
           tips = coalesce(v_tips, tips)
     where id = v_id;
    return jsonb_build_object(
      'action', 'appended',
      'id', v_id,
      'title', v_title,
      'category', v_category,
      'count', v_count
    );
  end if;

  select greatest(coalesce(max(s.chapter_number), 0), count(*)) + 1
    into v_chapter
  from public.studies s
  where s.category = v_category
    and btrim(coalesce(s.title, '')) <> ''
    and left(btrim(s.title), 2) <> '__'
    and s.title <> 'CURRICULUM_TOPIC_ORDER';

  insert into public.studies (title, pgn_text, category, chapter_number, tips)
  values (v_title, v_pgn, v_category, v_chapter, v_tips)
  returning id into v_id;

  return jsonb_build_object(
    'action', 'created',
    'id', v_id,
    'title', v_title,
    'category', v_category,
    'chapter_number', v_chapter,
    'count', v_count
  );
end;
$$;

create or replace function public.portal_pdf_import_training(
  p_training_type text,
  p_opening_name text,
  p_rows jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_training_type text := coalesce(nullif(btrim(coalesce(p_training_type, '')), ''), 'Openings');
  v_opening_name text := coalesce(nullif(btrim(coalesce(p_opening_name, '')), ''), 'General Topics');
  v_row jsonb;
  v_tags text[];
  v_existing_count integer;
  v_next_order integer;
  v_inserted integer := 0;
begin
  perform public.portal_pdf_require_staff();

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'at least one training row is required';
  end if;

  select count(*)
    into v_existing_count
  from public.opening_studies os
  where os.training_type = v_training_type
    and os.opening_name = v_opening_name;

  v_next_order := v_existing_count + 1;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    if btrim(coalesce(v_row->>'line_title', '')) = '' then
      raise exception 'line_title is required for every training row';
    end if;
    if btrim(coalesce(v_row->>'pgn', '')) = '' then
      raise exception 'pgn is required for every training row';
    end if;

    if jsonb_typeof(coalesce(v_row->'tags', '[]'::jsonb)) = 'array' then
      select coalesce(array_agg(btrim(value)), '{}'::text[])
        into v_tags
      from jsonb_array_elements_text(v_row->'tags') as value
      where btrim(value) <> '';
    else
      v_tags := '{}'::text[];
    end if;

    insert into public.opening_studies (
      training_type,
      opening_name,
      line_title,
      side,
      level,
      result,
      pgn,
      description,
      tags,
      order_index
    ) values (
      v_training_type,
      v_opening_name,
      btrim(v_row->>'line_title'),
      coalesce(nullif(btrim(v_row->>'side'), ''), 'White'),
      coalesce(nullif(btrim(v_row->>'level'), ''), 'Intermediate'),
      coalesce(nullif(btrim(v_row->>'result'), ''), '*'),
      v_row->>'pgn',
      coalesce(btrim(v_row->>'description'), ''),
      coalesce(v_tags, '{}'::text[]),
      v_next_order
    );

    v_next_order := v_next_order + 1;
    v_inserted := v_inserted + 1;
  end loop;

  return jsonb_build_object(
    'action', 'inserted',
    'count', v_inserted,
    'training_type', v_training_type,
    'opening_name', v_opening_name,
    'first_order_index', v_existing_count + 1
  );
end;
$$;

revoke all on function public.portal_pdf_puzzle_categories() from public, anon;
revoke all on function public.portal_pdf_training_types() from public, anon;
revoke all on function public.portal_pdf_study_titles(integer) from public, anon;
revoke all on function public.portal_pdf_study_target(integer, text) from public, anon;
revoke all on function public.portal_pdf_import_puzzle(text, text, text) from public, anon;
revoke all on function public.portal_pdf_save_study(integer, text, text, text) from public, anon;
revoke all on function public.portal_pdf_import_training(text, text, jsonb) from public, anon;

grant execute on function public.portal_pdf_puzzle_categories() to authenticated;
grant execute on function public.portal_pdf_training_types() to authenticated;
grant execute on function public.portal_pdf_study_titles(integer) to authenticated;
grant execute on function public.portal_pdf_study_target(integer, text) to authenticated;
grant execute on function public.portal_pdf_import_puzzle(text, text, text) to authenticated;
grant execute on function public.portal_pdf_save_study(integer, text, text, text) to authenticated;
grant execute on function public.portal_pdf_import_training(text, text, jsonb) to authenticated;

notify pgrst, 'reload schema';
