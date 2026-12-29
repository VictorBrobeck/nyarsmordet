-- Nyårsmordet – schema, RLS och RPC:er. Kör i Supabase SQL Editor (eller `supabase db push`).
-- Se supabase/README.md. Principer (docs/PLAN.md avsnitt 8):
--   * RLS är påslaget på ALLA tabeller med deny-all för anon/authenticated; inga tabellrättigheter alls.
--   * All åtkomst går via SECURITY DEFINER-RPC:er (search_path = '') som kräver en per-spelare-token
--     (slumpad, bara sha256-hash lagras) eller värdens token.
--   * Varje spelare kan bara hämta sin egen roll (nm_get_role).
--   * Lösningen och falska markeringar ligger i case_secrets och lämnas BARA ut av nm_reveal i fasen 'reveal'.
--   * Röster är anonyma: lagras med en saltad hash av väljaren (saltet är per spel och nås inte av klienter),
--     räknas per omgång och raderas när omgången räknats. Hashen förhindrar dubbelröst.
--   * Selfies (komprimerad JPEG som data-URL) i tabellen selfies; raderas av nm_host_end_game och nm_cleanup_expired.
-- Fasläget (fas, omgång, nedräkning, häktad, gruppens tidsfönster, resultat) ligger i games.
-- Alla tider i spelinnehållet är festminuter (minuter sedan festens start i världsfilen).

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- Hjälpfunktioner i ett eget schema som PostgREST inte exponerar.
create schema if not exists nm_private;
revoke all on schema nm_private from public;

-- ---------------------------------------------------------------------------
-- Tabeller
-- ---------------------------------------------------------------------------

create table public.games (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z]{4}$'),
  world_id text not null check (world_id ~ '^[a-z0-9-]{1,40}$'),
  host_token_hash bytea not null unique,
  phase text not null default 'lobby' check (phase in ('lobby', 'intro', 'play', 'discuss', 'vote', 'detention', 'reveal')),
  round int not null default 0 check (round between 0 and 12),
  max_rounds int not null check (max_rounds between 2 and 12),
  planned_players int not null check (planned_players between 4 and 16),
  durations jsonb not null,
  phase_started_at timestamptz,
  started_at timestamptz,
  detained_id uuid,
  victim_id text,
  window_from int,
  window_to int,
  last_result jsonb,
  outcome text check (outcome in ('group', 'murderer')),
  convicted_id uuid,
  vote_salt bytea not null default extensions.gen_random_bytes(32),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '12 hours'
);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games (id) on delete cascade,
  token_hash bytea not null unique,
  name text not null check (char_length(name) between 1 and 24),
  lang text not null default 'sv' check (lang in ('sv', 'en')),
  is_host boolean not null default false,
  char_id text,
  sticker text,
  ready boolean not null default false,
  joined_at timestamptz not null default clock_timestamp()
);
create index players_game_idx on public.players (game_id);

-- Privat falldata per spelare: rollkort (roll, egna 10 rader) och förberäknade tvingade kort.
create table public.roles (
  player_id uuid primary key references public.players (id) on delete cascade,
  game_id uuid not null references public.games (id) on delete cascade,
  role jsonb not null,
  forced jsonb not null
);
create index roles_game_idx on public.roles (game_id);

-- Lösning, falska markeringar, offrets tidslinje. Lämnas ut av nm_reveal i fasen 'reveal'.
create table public.case_secrets (
  game_id uuid primary key references public.games (id) on delete cascade,
  seed text not null,
  murderer_id uuid not null,
  false_line_ids text[] not null,
  reveal jsonb not null
);

create table public.timeline_lines (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  round int not null,
  line_id text not null,
  line jsonb not null,
  position int not null,
  unique (game_id, player_id, round)
);
create index timeline_game_idx on public.timeline_lines (game_id, position);

create table public.votes (
  game_id uuid not null references public.games (id) on delete cascade,
  round int not null,
  voter_hash bytea not null,
  ballot jsonb not null,
  primary key (game_id, round, voter_hash)
);

create table public.detentions (
  id bigint generated always as identity primary key,
  game_id uuid not null references public.games (id) on delete cascade,
  round int not null,
  player_id uuid not null references public.players (id) on delete cascade,
  question jsonb,
  card jsonb,
  template_id text,
  created_at timestamptz not null default clock_timestamp()
);
create index detentions_game_idx on public.detentions (game_id, id);

create table public.selfies (
  player_id uuid primary key references public.players (id) on delete cascade,
  game_id uuid not null references public.games (id) on delete cascade,
  data text not null check (char_length(data) <= 120000 and data ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$'),
  updated_at timestamptz not null default now()
);
create index selfies_game_idx on public.selfies (game_id);

-- RLS på allt, deny-all, inga rättigheter för klientrollerna.
do $$
declare
  t text;
begin
  foreach t in array array['games', 'players', 'roles', 'case_secrets', 'timeline_lines', 'votes', 'detentions', 'selfies'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('create policy nm_deny_all on public.%I as restrictive for all to anon, authenticated using (false) with check (false)', t);
  end loop;
end
$$;
revoke all on sequence public.detentions_id_seq from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Hjälpfunktioner (nm_private, ej exponerade)
-- ---------------------------------------------------------------------------

create function nm_private.hash(p text) returns bytea
language sql immutable set search_path = ''
as $$ select extensions.digest(convert_to(coalesce(p, ''), 'UTF8'), 'sha256') $$;

create function nm_private.new_token() returns text
language sql volatile set search_path = ''
as $$ select encode(extensions.gen_random_bytes(32), 'hex') $$;

create function nm_private.fail(p_code text) returns void
language plpgsql set search_path = ''
as $$ begin raise exception 'nm:%', p_code using errcode = 'P0001'; end $$;

create function nm_private.clean_name(p text) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  n text := btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'));
begin
  if char_length(n) < 1 or char_length(n) > 24 then perform nm_private.fail('bad-name'); end if;
  return n;
end
$$;

create function nm_private.me(p_token text) returns public.players
language plpgsql stable set search_path = ''
as $$
declare
  p public.players;
begin
  select * into p from public.players where token_hash = nm_private.hash(p_token);
  if not found then perform nm_private.fail('forbidden'); end if;
  return p;
end
$$;

create function nm_private.host_game(p_host_token text) returns public.games
language plpgsql set search_path = ''
as $$
declare
  g public.games;
begin
  select * into g from public.games where host_token_hash = nm_private.hash(p_host_token) for update;
  if not found then perform nm_private.fail('forbidden'); end if;
  return g;
end
$$;

create function nm_private.ms(t timestamptz) returns bigint
language sql immutable set search_path = ''
as $$ select case when t is null then null else (extract(epoch from t) * 1000)::bigint end $$;

create function nm_private.vote_kind(p_round int, p_max int) returns text
language sql immutable set search_path = ''
as $$ select case when p_round <= 1 then 'detain-only' when p_round >= p_max then 'convict-only' else 'choice' end $$;

create function nm_private.voter_hash(g public.games, p_player uuid) returns bytea
language sql stable set search_path = ''
as $$ select extensions.digest(g.vote_salt || convert_to(p_player::text || ':' || g.round::text, 'UTF8'), 'sha256') $$;

-- Den enda med flest röster bland p_targets, eller null vid lika/inga röster: {target, votes}.
create function nm_private.unique_top(p_targets text[]) returns jsonb
language sql immutable set search_path = ''
as $$
  with c as (select t, count(*)::int as n from unnest(p_targets) as t group by t),
       m as (select max(n) as mx from c)
  select case when (select count(*) from c, m where c.n = m.mx) = 1
              then (select jsonb_build_object('target', t, 'votes', n) from c, m where c.n = m.mx)
              else null end
$$;

-- Samma regler som src/game/rules.ts resolveVote (testerna i tests/rules.test.ts beskriver dem).
create function nm_private.resolve_vote(p_kind text, p_ballots jsonb, p_eligible int) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  detain_t text[];
  convict_t text[];
  n_keep int;
  n_detain int;
  n_convict int;
  top jsonb;
  needed int := p_eligible / 2 + 1;
  mx int;
  winners int;
begin
  select coalesce(array_agg(b ->> 'target') filter (where b ->> 'action' = 'detain'), '{}'),
         coalesce(array_agg(b ->> 'target') filter (where b ->> 'action' = 'convict'), '{}'),
         count(*) filter (where b ->> 'action' = 'keep')
    into detain_t, convict_t, n_keep
    from jsonb_array_elements(coalesce(p_ballots, '[]'::jsonb)) as b;
  n_detain := cardinality(detain_t);
  n_convict := cardinality(convict_t);

  if p_kind = 'detain-only' then
    if n_detain = 0 then return jsonb_build_object('kind', 'none', 'reason', 'novotes'); end if;
    top := nm_private.unique_top(detain_t);
    if top is null then return jsonb_build_object('kind', 'none', 'reason', 'tie'); end if;
    return jsonb_build_object('kind', 'detain', 'target', top ->> 'target', 'votes', (top ->> 'votes')::int);
  end if;

  if p_kind = 'choice' then
    mx := greatest(n_keep, n_detain, n_convict);
    winners := (n_keep = mx)::int + (n_detain = mx)::int + (n_convict = mx)::int;
    if mx = 0 or winners > 1 or n_keep = mx then return jsonb_build_object('kind', 'keep'); end if;
    if n_detain = mx then
      top := nm_private.unique_top(detain_t);
      if top is null then return jsonb_build_object('kind', 'keep'); end if;
      return jsonb_build_object('kind', 'detain', 'target', top ->> 'target', 'votes', (top ->> 'votes')::int);
    end if;
  end if;

  -- Dom (convict-only, eller choice där "Döm" fick flest röster).
  top := nm_private.unique_top(convict_t);
  if top is not null and (top ->> 'votes')::int >= needed then
    return jsonb_build_object('kind', 'convicted', 'target', top ->> 'target', 'votes', (top ->> 'votes')::int, 'needed', needed);
  end if;
  return jsonb_build_object('kind', 'acquitted', 'target', top -> 'target', 'votes', coalesce((top ->> 'votes')::int, 0), 'needed', needed);
end
$$;

create function nm_private.snapshot(p_game uuid, p_player uuid) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  g public.games;
  d public.detentions;
  eligible int;
  voted int;
  mine jsonb;
begin
  select * into g from public.games where id = p_game;
  select * into d from public.detentions where game_id = p_game order by id desc limit 1;
  if g.phase = 'vote' then
    select count(*) into eligible from public.players where game_id = p_game and id is distinct from g.detained_id;
    select count(*) into voted from public.votes where game_id = p_game and round = g.round;
    select ballot into mine from public.votes where game_id = p_game and round = g.round and voter_hash = nm_private.voter_hash(g, p_player);
  end if;
  return jsonb_build_object(
    'game', jsonb_build_object(
      'id', g.id, 'code', g.code, 'worldId', g.world_id, 'phase', g.phase, 'round', g.round,
      'maxRounds', g.max_rounds, 'plannedPlayers', g.planned_players, 'durations', g.durations,
      'phaseStartedAt', nm_private.ms(g.phase_started_at), 'startedAt', nm_private.ms(g.started_at),
      'detainedId', g.detained_id, 'victimId', g.victim_id,
      'window', case when g.window_from is null then null else jsonb_build_object('from', g.window_from, 'to', g.window_to) end,
      'lastResult', g.last_result,
      'detention', case when d.id is null then null
                        else jsonb_build_object('round', d.round, 'playerId', d.player_id, 'question', d.question, 'card', d.card) end,
      'outcome', case when g.phase = 'reveal' then g.outcome end,
      'convictedId', case when g.phase = 'reveal' then g.convicted_id end
    ),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'lang', p.lang, 'isHost', p.is_host, 'charId', p.char_id, 'sticker', p.sticker,
        'ready', p.ready, 'hasSelfie', exists (select 1 from public.selfies s where s.player_id = p.id)
      ) order by p.joined_at, p.id)
      from public.players p where p.game_id = p_game), '[]'::jsonb),
    'timeline', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'playerId', t.player_id, 'round', t.round, 'line', t.line) order by t.position, t.id)
      from public.timeline_lines t where t.game_id = p_game), '[]'::jsonb),
    'vote', case when g.phase = 'vote' then jsonb_build_object(
      'round', g.round, 'kind', nm_private.vote_kind(g.round, g.max_rounds),
      'voted', voted, 'eligible', eligible, 'mine', mine) end
  );
end
$$;

revoke all on all functions in schema nm_private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- RPC:er för klienten (public, SECURITY DEFINER)
-- ---------------------------------------------------------------------------

create function public.nm_create_game(p_name text, p_lang text, p_planned int, p_max_rounds int, p_world text, p_durations jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  letters constant text := 'ABCDEFGHJKLMNPRSTUVWXYZ';
  v_code text;
  v_host_token text := nm_private.new_token();
  v_player_token text := nm_private.new_token();
  v_game uuid;
  v_player uuid;
  v_name text := nm_private.clean_name(p_name);
begin
  if p_lang is null or p_lang not in ('sv', 'en') then perform nm_private.fail('invalid'); end if;
  if p_planned is null or p_planned not between 4 and 16 then perform nm_private.fail('invalid'); end if;
  if p_max_rounds is null or p_max_rounds not between 2 and 12 then perform nm_private.fail('invalid'); end if;
  if p_world is null or p_world !~ '^[a-z0-9-]{1,40}$' then perform nm_private.fail('invalid'); end if;
  if jsonb_typeof(p_durations) is distinct from 'object' or octet_length(p_durations::text) > 400 then perform nm_private.fail('invalid'); end if;
  for attempt in 1..50 loop
    v_code := '';
    for i in 1..4 loop
      v_code := v_code || substr(letters, 1 + floor(random() * length(letters))::int, 1);
    end loop;
    exit when not exists (select 1 from public.games where code = v_code);
    if attempt = 50 then perform nm_private.fail('invalid'); end if;
  end loop;
  insert into public.games (code, world_id, host_token_hash, max_rounds, planned_players, durations)
  values (v_code, p_world, nm_private.hash(v_host_token), p_max_rounds, p_planned, p_durations)
  returning id into v_game;
  insert into public.players (game_id, token_hash, name, lang, is_host)
  values (v_game, nm_private.hash(v_player_token), v_name, p_lang, true)
  returning id into v_player;
  return jsonb_build_object('gameId', v_game, 'code', v_code, 'playerId', v_player, 'playerToken', v_player_token, 'hostToken', v_host_token);
end
$$;

create function public.nm_join_game(p_code text, p_name text, p_lang text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  g public.games;
  v_token text := nm_private.new_token();
  v_player uuid;
  v_name text;
  v_code text := upper(btrim(coalesce(p_code, '')));
begin
  if v_code !~ '^[A-Z]{4}$' then perform nm_private.fail('bad-code'); end if;
  v_name := nm_private.clean_name(p_name);
  if p_lang is null or p_lang not in ('sv', 'en') then perform nm_private.fail('invalid'); end if;
  select * into g from public.games where code = v_code for update;
  if not found then perform nm_private.fail('not-found'); end if;
  if g.phase <> 'lobby' then perform nm_private.fail('started'); end if;
  if (select count(*) from public.players where game_id = g.id) >= g.planned_players then perform nm_private.fail('full'); end if;
  insert into public.players (game_id, token_hash, name, lang) values (g.id, nm_private.hash(v_token), v_name, p_lang)
  returning id into v_player;
  return jsonb_build_object('gameId', g.id, 'code', g.code, 'playerId', v_player, 'playerToken', v_token);
end
$$;

create function public.nm_get_state(p_token text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  me public.players := nm_private.me(p_token);
begin
  return nm_private.snapshot(me.game_id, me.id);
end
$$;

-- Bara den egna rollen (inte de tvingade korten), och först när spelet startat.
create function public.nm_get_role(p_token text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  me public.players := nm_private.me(p_token);
begin
  return (select r.role from public.roles r join public.games g on g.id = r.game_id
           where r.player_id = me.id and g.phase <> 'lobby');
end
$$;

create function public.nm_set_lang(p_token text, p_lang text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me public.players := nm_private.me(p_token);
begin
  if p_lang is null or p_lang not in ('sv', 'en') then perform nm_private.fail('invalid'); end if;
  update public.players set lang = p_lang where id = me.id;
end
$$;

create function public.nm_set_ready(p_token text, p_ready boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me public.players := nm_private.me(p_token);
begin
  update public.players set ready = coalesce(p_ready, false) where id = me.id;
end
$$;

create function public.nm_upload_selfie(p_token text, p_data text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me public.players := nm_private.me(p_token);
begin
  if p_data is null or char_length(p_data) > 120000 or p_data !~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$' then
    perform nm_private.fail('invalid');
  end if;
  if (select phase from public.games where id = me.game_id) = 'reveal' then perform nm_private.fail('bad-phase'); end if;
  insert into public.selfies (player_id, game_id, data) values (me.id, me.game_id, p_data)
  on conflict (player_id) do update set data = excluded.data, updated_at = now();
end
$$;

create function public.nm_get_selfies(p_token text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  me public.players := nm_private.me(p_token);
begin
  return coalesce((select jsonb_object_agg(s.player_id, s.data) from public.selfies s where s.game_id = me.game_id), '{}'::jsonb);
end
$$;

-- Lägger en av spelarens EGNA rader; raden kopieras ur roles så att den inte går att förfalska.
create function public.nm_add_line(p_token text, p_line_id text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me public.players := nm_private.me(p_token);
  g public.games;
  v_line jsonb;
begin
  select * into g from public.games where id = me.game_id for update;
  if g.phase not in ('play', 'discuss') then perform nm_private.fail('bad-phase'); end if;
  if g.detained_id = me.id then perform nm_private.fail('forbidden'); end if;
  if exists (select 1 from public.timeline_lines where game_id = g.id and player_id = me.id and round = g.round) then
    perform nm_private.fail('invalid');
  end if;
  select l - 'id' - 'isFalse' into v_line
    from public.roles r, jsonb_array_elements(r.role -> 'lines') as l
   where r.player_id = me.id and l ->> 'id' = p_line_id;
  if v_line is null then perform nm_private.fail('invalid'); end if;
  insert into public.timeline_lines (game_id, player_id, round, line_id, line, position)
  values (g.id, me.id, g.round, p_line_id, v_line,
          coalesce((select max(position) from public.timeline_lines where game_id = g.id), 0) + 1);
end
$$;

create function public.nm_undo_line(p_token text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me public.players := nm_private.me(p_token);
  g public.games;
begin
  select * into g from public.games where id = me.game_id;
  if g.phase not in ('play', 'discuss') then perform nm_private.fail('bad-phase'); end if;
  delete from public.timeline_lines where game_id = g.id and player_id = me.id and round = g.round;
end
$$;

-- Gruppens gemensamma ordning: hela listan i ny ordning (senaste ändringen gäller).
create function public.nm_reorder(p_token text, p_entry_ids uuid[])
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me public.players := nm_private.me(p_token);
  n int;
begin
  perform 1 from public.games where id = me.game_id for update;
  select count(*) into n from public.timeline_lines where game_id = me.game_id;
  if coalesce(cardinality(p_entry_ids), 0) <> n
     or (select count(distinct x) from unnest(p_entry_ids) as x) <> n
     or exists (select 1 from unnest(p_entry_ids) as x
                 where not exists (select 1 from public.timeline_lines t where t.id = x and t.game_id = me.game_id)) then
    perform nm_private.fail('invalid');
  end if;
  update public.timeline_lines t set position = o.ord
    from unnest(p_entry_ids) with ordinality as o(id, ord)
   where t.id = o.id and t.game_id = me.game_id;
end
$$;

create function public.nm_set_window(p_token text, p_from int, p_to int)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me public.players := nm_private.me(p_token);
  g public.games;
begin
  select * into g from public.games where id = me.game_id for update;
  if g.phase in ('lobby', 'reveal') then perform nm_private.fail('bad-phase'); end if;
  if p_from is null or p_to is null or p_from < 0 or p_to <= p_from or p_to - p_from > 1440 then perform nm_private.fail('invalid'); end if;
  update public.games set window_from = p_from, window_to = p_to where id = g.id;
end
$$;

create function public.nm_vote(p_token text, p_ballot jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me public.players := nm_private.me(p_token);
  g public.games;
  v_kind text;
  v_action text := p_ballot ->> 'action';
  v_target uuid;
  v_ballot jsonb;
begin
  select * into g from public.games where id = me.game_id for update;
  if g.phase <> 'vote' then perform nm_private.fail('bad-phase'); end if;
  if g.detained_id = me.id then perform nm_private.fail('forbidden'); end if;
  v_kind := nm_private.vote_kind(g.round, g.max_rounds);
  if p_ballot ? 'target' then
    begin
      v_target := (p_ballot ->> 'target')::uuid;
    exception when invalid_text_representation then
      perform nm_private.fail('invalid');
    end;
    if not exists (select 1 from public.players where id = v_target and game_id = g.id) then perform nm_private.fail('invalid'); end if;
  end if;
  if v_action = 'keep' and v_kind = 'choice' and v_target is null then
    v_ballot := jsonb_build_object('action', 'keep');
  elsif v_action = 'detain' and v_kind <> 'convict-only' and v_target is not null and v_target is distinct from g.detained_id then
    v_ballot := jsonb_build_object('action', 'detain', 'target', v_target);
  elsif v_action = 'convict' and v_kind <> 'detain-only' and v_target is not null then
    v_ballot := jsonb_build_object('action', 'convict', 'target', v_target);
  else
    perform nm_private.fail('invalid');
  end if;
  insert into public.votes (game_id, round, voter_hash, ballot) values (g.id, g.round, nm_private.voter_hash(g, me.id), v_ballot)
  on conflict (game_id, round, voter_hash) do update set ballot = excluded.ballot;
end
$$;

create function public.nm_reveal(p_token text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  me public.players := nm_private.me(p_token);
  g public.games;
  s public.case_secrets;
begin
  select * into g from public.games where id = me.game_id;
  if g.phase <> 'reveal' then perform nm_private.fail('bad-phase'); end if;
  select * into s from public.case_secrets where game_id = g.id;
  return s.reveal || jsonb_build_object('falseEntryIds', coalesce((
    select jsonb_agg(t.id) from public.timeline_lines t where t.game_id = g.id and t.line_id = any (s.false_line_ids)), '[]'::jsonb));
end
$$;

-- --- Värden ------------------------------------------------------------------

-- Steg 1 av start: en spelares privata falldata (roll + tvingade kort). Anropas en gång per spelare.
create function public.nm_host_upload_role(p_host_token text, p_player uuid, p_role jsonb, p_forced jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  g public.games := nm_private.host_game(p_host_token);
begin
  if g.phase <> 'lobby' then perform nm_private.fail('bad-phase'); end if;
  if not exists (select 1 from public.players where id = p_player and game_id = g.id) then perform nm_private.fail('invalid'); end if;
  if jsonb_typeof(p_role -> 'lines') is distinct from 'array' or jsonb_array_length(p_role -> 'lines') <> 10
     or jsonb_typeof(p_forced) is distinct from 'object' or octet_length(p_forced::text) > 800000 then
    perform nm_private.fail('invalid');
  end if;
  insert into public.roles (player_id, game_id, role, forced) values (p_player, g.id, p_role, p_forced)
  on conflict (player_id) do update set role = excluded.role, forced = excluded.forced;
end
$$;

-- Steg 2: tilldelning, lösning och falska markeringar; spelet går till intro.
create function public.nm_host_seed(p_host_token text, p_payload jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  g public.games := nm_private.host_game(p_host_token);
  n int;
  a jsonb;
begin
  if g.phase <> 'lobby' then perform nm_private.fail('bad-phase'); end if;
  select count(*) into n from public.players where game_id = g.id;
  if n < 4 or (select count(*) from public.roles where game_id = g.id) <> n
     or jsonb_array_length(p_payload -> 'assignments') <> n then
    perform nm_private.fail('invalid');
  end if;
  for a in select * from jsonb_array_elements(p_payload -> 'assignments') loop
    update public.players set char_id = a ->> 'charId', sticker = a ->> 'sticker', ready = false
     where id = (a ->> 'playerId')::uuid and game_id = g.id;
    if not found then perform nm_private.fail('invalid'); end if;
  end loop;
  if not exists (select 1 from public.players where id = (p_payload ->> 'murdererId')::uuid and game_id = g.id) then
    perform nm_private.fail('invalid');
  end if;
  insert into public.case_secrets (game_id, seed, murderer_id, false_line_ids, reveal)
  values (g.id, coalesce(p_payload ->> 'seed', ''), (p_payload ->> 'murdererId')::uuid,
          coalesce(array(select jsonb_array_elements_text(p_payload -> 'falseLineIds')), '{}'), p_payload -> 'reveal');
  update public.games set phase = 'intro', victim_id = p_payload ->> 'victimId', started_at = now(), phase_started_at = now()
   where id = g.id;
end
$$;

-- Nästa fas utanför röstningen: intro -> play (omgång 1), play -> discuss -> vote, detention -> play (nästa omgång).
create function public.nm_host_advance(p_host_token text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  g public.games := nm_private.host_game(p_host_token);
  v_next text;
begin
  v_next := case g.phase when 'intro' then 'play' when 'play' then 'discuss' when 'discuss' then 'vote' when 'detention' then 'play' end;
  if v_next is null then perform nm_private.fail('bad-phase'); end if;
  update public.games
     set phase = v_next, round = case when v_next = 'play' then g.round + 1 else g.round end, phase_started_at = now()
   where id = g.id;
end
$$;

create function public.nm_host_close_vote(p_host_token text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  g public.games := nm_private.host_game(p_host_token);
  v_kind text := nm_private.vote_kind(g.round, g.max_rounds);
  v_eligible int;
  v_ballots jsonb;
  v_result jsonb;
  v_murderer uuid;
  v_target uuid;
begin
  if g.phase <> 'vote' then perform nm_private.fail('bad-phase'); end if;
  select murderer_id into v_murderer from public.case_secrets where game_id = g.id;
  select count(*) into v_eligible from public.players where game_id = g.id and id is distinct from g.detained_id;
  select coalesce(jsonb_agg(ballot), '[]'::jsonb) into v_ballots from public.votes where game_id = g.id and round = g.round;
  v_result := nm_private.resolve_vote(v_kind, v_ballots, v_eligible);
  -- Rösterna raderas när omgången räknats; bara resultatet sparas.
  delete from public.votes where game_id = g.id and round = g.round;

  if v_result ->> 'kind' = 'detain' then
    v_target := (v_result ->> 'target')::uuid;
    update public.games set phase = 'detention', detained_id = v_target, last_result = v_result, phase_started_at = now() where id = g.id;
    insert into public.detentions (game_id, round, player_id) values (g.id, g.round, v_target);
  elsif v_result ->> 'kind' = 'convicted' then
    v_target := (v_result ->> 'target')::uuid;
    update public.games
       set phase = 'reveal', convicted_id = v_target, outcome = case when v_target = v_murderer then 'group' else 'murderer' end,
           last_result = v_result, phase_started_at = now()
     where id = g.id;
  elsif g.round >= g.max_rounds then
    update public.games set phase = 'reveal', outcome = 'murderer', last_result = v_result, phase_started_at = now() where id = g.id;
  else
    update public.games set phase = 'play', round = g.round + 1, last_result = v_result, phase_started_at = now() where id = g.id;
  end if;
end
$$;

-- Frågan till den häktade (rum + tidsfönster): visar ett förberäknat kort med en mall som inte visats förut.
create function public.nm_host_ask_detention(p_host_token text, p_room text, p_from int, p_to int)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  g public.games := nm_private.host_game(p_host_token);
  d public.detentions;
  v_candidates jsonb;
  v_pick jsonb;
begin
  select * into d from public.detentions where game_id = g.id order by id desc limit 1;
  if g.phase <> 'detention' or d.id is null or d.round <> g.round or d.question is not null then perform nm_private.fail('bad-phase'); end if;
  select r.forced -> (p_room || '|' || p_from || '|' || p_to) into v_candidates from public.roles r where r.player_id = d.player_id;
  if v_candidates is null or jsonb_typeof(v_candidates) <> 'array' or jsonb_array_length(v_candidates) = 0 then
    perform nm_private.fail('invalid');
  end if;
  select c into v_pick from jsonb_array_elements(v_candidates) with ordinality as x(c, ord)
   where not exists (select 1 from public.detentions o where o.game_id = g.id and o.player_id = d.player_id and o.template_id = c ->> 't')
   order by ord limit 1;
  v_pick := coalesce(v_pick, v_candidates -> 0);
  update public.detentions
     set question = jsonb_build_object('room', p_room, 'from', p_from, 'to', p_to), card = v_pick -> 'text', template_id = v_pick ->> 't'
   where id = d.id;
end
$$;

-- Avslutar spelet: raderar allt (spelare, roller, lösning, rader, röster, selfies) via cascade.
create function public.nm_host_end_game(p_host_token text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  g public.games := nm_private.host_game(p_host_token);
begin
  delete from public.games where id = g.id;
end
$$;

-- Städning av gamla spel (12 timmar). Inte åtkomlig för klienter; körs av pg_cron om det finns.
create function public.nm_cleanup_expired()
returns int language plpgsql security definer set search_path = ''
as $$
declare
  n int;
begin
  delete from public.games where expires_at < now();
  get diagnostics n = row_count;
  return n;
end
$$;

-- Rättigheter: bara klient-RPC:erna får anropas av anon/authenticated (rör inga andra funktioner i projektet).
do $$
declare
  f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'nm\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'nm_create_game(text, text, int, int, text, jsonb)',
    'nm_join_game(text, text, text)',
    'nm_get_state(text)',
    'nm_get_role(text)',
    'nm_set_lang(text, text)',
    'nm_set_ready(text, boolean)',
    'nm_upload_selfie(text, text)',
    'nm_get_selfies(text)',
    'nm_add_line(text, text)',
    'nm_undo_line(text)',
    'nm_reorder(text, uuid[])',
    'nm_set_window(text, int, int)',
    'nm_vote(text, jsonb)',
    'nm_reveal(text)',
    'nm_host_upload_role(text, uuid, jsonb, jsonb)',
    'nm_host_seed(text, jsonb)',
    'nm_host_advance(text)',
    'nm_host_close_vote(text)',
    'nm_host_ask_detention(text, text, int, int)',
    'nm_host_end_game(text)'
  ] loop
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end
$$;

-- pg_cron (om tillägget är aktiverat i projektet): städa varje timme. Annars: se supabase/README.md.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $cron$ select cron.schedule('nm-cleanup-expired', '17 * * * *', 'select public.nm_cleanup_expired()') $cron$;
  end if;
end
$$;
