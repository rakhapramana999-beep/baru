/*
# Publish story RPC

1. Purpose
- Adds the transactional publish_story(p_story_id, p_version_id) RPC that promotes a draft version to published, supersedes the prior published version, and marks the story as published.

2. Security
- SECURITY INVOKER so the caller's RLS applies. Only the story owner or an administrator may call it successfully (enforced inside the function body).
- EXECUTE granted to authenticated.

3. Notes
- Validates the version is a draft and the narrative_document is a JSON object.
- For branching-v1, requires startNodeId and a non-empty nodes array.
- Supersedes any existing published version (published -> superseded) via the immutable-version trigger's allowed transition.
*/

create or replace function public.publish_story(p_story_id uuid, p_version_id uuid)
returns public.stories
language plpgsql
security invoker
set search_path = public
as $$
declare s public.stories;
declare v public.story_versions;
begin
  select * into s from public.stories where id = p_story_id for update;
  if not found then raise exception 'STORY_NOT_FOUND'; end if;
  if s.creator_id <> auth.uid() and not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  select * into v from public.story_versions where id = p_version_id and story_id = p_story_id for update;
  if not found then raise exception 'VERSION_NOT_FOUND'; end if;
  if v.status <> 'draft' then raise exception 'VERSION_NOT_DRAFT'; end if;
  if jsonb_typeof(v.narrative_document) <> 'object' then raise exception 'INVALID_NARRATIVE'; end if;
  if v.format = 'branching-v1' and (
    not (v.narrative_document ? 'startNodeId') or
    jsonb_typeof(v.narrative_document->'nodes') <> 'array' or
    jsonb_array_length(v.narrative_document->'nodes') = 0
  ) then raise exception 'INVALID_NARRATIVE'; end if;

  if s.published_version_id is not null then
    update public.story_versions set status = 'superseded'
    where id = s.published_version_id and status = 'published';
  end if;
  update public.story_versions set status = 'published', published_at = now()
  where id = p_version_id returning * into v;
  update public.stories set status = 'published', published_version_id = p_version_id, updated_at = now()
  where id = p_story_id returning * into s;
  return s;
end;
$$;
grant execute on function public.publish_story(uuid, uuid) to authenticated;
