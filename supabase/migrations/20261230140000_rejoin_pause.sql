-- Lekas omtest v4 / Victor 13:50 (30 dec): återanslutning (B21) och paus (B22). Samma regler som
-- src/net/local-server.ts; testat i supabase/tests/rejoin-pause.sql.
--
-- Återanslutning: en spelare som tappat sin session (annan webbläsare, privat läge, lånad mobil) går med med
-- spelkod + samma namn. nm_request_rejoin skapar en begäran med NYA tokens (bara hashen lagras) och vägrar om
-- spelaren är ansluten (hjärtslag via nm_heartbeat de senaste 30 s): nm:connected. Värden släpper in igen
-- med nm_answer_rejoin (när värden själv återansluter: vilken annan spelare som helst). Då byts spelarens
-- token (och värdtoken), den gamla slutar gälla, och roll, rader och hemligheter ligger kvar på samma
-- spelar-id. Den som väntar frågar nm_rejoin_status. En begäran gäller i 10 minuter.
--
-- Paus: nm_host_set_paused (bara värden). Under pausen står games.paused_at; nm_vote vägrar (nm:paused) och
-- nm_close_vote_if_due stänger inte. Vid återupptagning flyttas phase_started_at och started_at fram med den
-- pausade tiden, så att röstningens deadline (nm_private.vote_deadline) får exakt den tid som var kvar.
-- Nästa fas (nm_host_advance) och värdens stängning av röstningen avslutar en pågående paus.

alter table public.players add column if not exists last_seen_at timestamptz not null default clock_timestamp();
alter table public.games add column if not exists paused_at timestamptz;

create table if not exists public.rejoin_requests (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games (id) on delete cascade,
  player_id uuid not null unique references public.players (id) on delete cascade,
  token_hash bytea not null unique,
  host_token_hash bytea unique,
  lang text not null default 'sv' check (lang in ('sv', 'en')),
  created_at timestamptz not null default now()
);
create index if not exists rejoin_requests_game_idx on public.rejoin_requests (game_id);

alter table public.rejoin_requests enable row level security;
alter table public.rejoin_requests force row level security;
revoke all on table public.rejoin_requests from public, anon, authenticated;
drop policy if exists nm_deny_all on public.rejoin_requests;
create policy nm_deny_all on public.rejoin_requests as restrictive for all to anon, authenticated using (false) with check (false);

-- --- Hjälpfunktioner ---------------------------------------------------------

create or replace function nm_private.is_connected(p public.players) returns boolean
language sql stable set search_path = ''
as $$ select p.last_seen_at > now() - interval '30 seconds' $$;

create or replace function nm_private.live_rejoin(p_game uuid) returns setof public.rejoin_requests
language sql stable set search_path = ''
as $$ select * from public.rejoin_requests where game_id = p_game and created_at > now() - interval '10 minutes' $$;

-- Avslutar en paus: allt som räknar tid flyttas fram lika mycket som pausen varade. Anroparen har låst raden.
create or replace function nm_private.resume(p_game uuid) returns void
language sql set search_path = ''
as $$
  update public.games
     set phase_started_at = phase_started_at + (now() - paused_at),
         started_at = started_at + (now() - paused_at),
         paused_at = null
   where id = p_game and paused_at is not null
$$;

-- Som i init, plus game.pausedAt och de väntande återanslutningarna (id + spelare, inga tokens).
create or replace function nm_private.snapshot(p_game uuid, p_player uuid) returns jsonb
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
      'pausedAt', nm_private.ms(g.paused_at),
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
      'voted', voted, 'eligible', eligible, 'mine', mine) end,
    'rejoins', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'playerId', r.player_id) order by r.created_at)
      from nm_private.live_rejoin(p_game) r), '[]'::jsonb)
  );
end
$$;

revoke all on function nm_private.is_connected(public.players) from public, anon, authenticated;
revoke all on function nm_private.live_rejoin(uuid) from public, anon, authenticated;
revoke all on function nm_private.resume(uuid) from public, anon, authenticated;
revoke all on function nm_private.snapshot(uuid, uuid) from public, anon, authenticated;

-- --- Återanslutning ----------------------------------------------------------

create or replace function public.nm_heartbeat(p_token text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me public.players := nm_private.me(p_token);
begin
  update public.players set last_seen_at = now() where id = me.id;
end
$$;

create or replace function public.nm_request_rejoin(p_code text, p_name text, p_lang text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  g public.games;
  p public.players;
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_name text;
  v_token text := nm_private.new_token();
  v_host text;
  v_id uuid;
begin
  if v_code !~ '^[A-Z]{4}$' then perform nm_private.fail('bad-code'); end if;
  v_name := nm_private.clean_name(p_name);
  if p_lang is null or p_lang not in ('sv', 'en') then perform nm_private.fail('invalid'); end if;
  select * into g from public.games where code = v_code for update;
  if not found then perform nm_private.fail('not-found'); end if;
  select * into p from public.players where game_id = g.id and lower(name) = lower(v_name);
  if not found then perform nm_private.fail('no-player'); end if;
  if nm_private.is_connected(p) then perform nm_private.fail('connected'); end if;
  if p.is_host then v_host := nm_private.new_token(); end if;
  delete from public.rejoin_requests where player_id = p.id;
  insert into public.rejoin_requests (game_id, player_id, token_hash, host_token_hash, lang)
  values (g.id, p.id, nm_private.hash(v_token), case when v_host is null then null else nm_private.hash(v_host) end, p_lang)
  returning id into v_id;
  return jsonb_build_object('requestId', v_id, 'gameId', g.id, 'code', g.code, 'playerId', p.id, 'playerToken', v_token)
         || case when v_host is null then '{}'::jsonb else jsonb_build_object('hostToken', v_host) end;
end
$$;

-- 'approved' när spelarens token är den nya, 'pending' medan begäran väntar; annars nm:forbidden.
create or replace function public.nm_rejoin_status(p_token text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  h bytea := nm_private.hash(p_token);
begin
  if exists (select 1 from public.players where token_hash = h) then return 'approved'; end if;
  if exists (select 1 from public.rejoin_requests where token_hash = h and created_at > now() - interval '10 minutes') then
    return 'pending';
  end if;
  perform nm_private.fail('forbidden');
  return null;
end
$$;

-- Värden släpper in en gäst; en annan spelare släpper in värden. Aldrig en ansluten spelare.
create or replace function public.nm_answer_rejoin(p_token text, p_request uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me public.players := nm_private.me(p_token);
  r public.rejoin_requests;
  target public.players;
begin
  perform 1 from public.games where id = me.game_id for update;
  select * into r from nm_private.live_rejoin(me.game_id) x where x.id = p_request;
  if not found then perform nm_private.fail('not-found'); end if;
  select * into target from public.players where id = r.player_id;
  if target.id = me.id or (not target.is_host and not me.is_host) then perform nm_private.fail('forbidden'); end if;
  delete from public.rejoin_requests where id = r.id;
  if not coalesce(p_accept, false) then return; end if;
  if nm_private.is_connected(target) then perform nm_private.fail('connected'); end if;
  update public.players set token_hash = r.token_hash, lang = r.lang, last_seen_at = now() where id = target.id;
  if r.host_token_hash is not null then
    update public.games set host_token_hash = r.host_token_hash where id = me.game_id;
  end if;
end
$$;

-- --- Paus ----------------------------------------------------------------------

create or replace function public.nm_host_set_paused(p_host_token text, p_paused boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  g public.games := nm_private.host_game(p_host_token);
begin
  if g.phase in ('lobby', 'reveal') then perform nm_private.fail('bad-phase'); end if;
  if coalesce(p_paused, false) then
    update public.games set paused_at = now() where id = g.id and paused_at is null;
  else
    perform nm_private.resume(g.id);
  end if;
end
$$;

create or replace function public.nm_close_vote_if_due(p_token text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  me public.players := nm_private.me(p_token);
  g public.games;
begin
  select * into g from public.games where id = me.game_id for update;
  if g.phase <> 'vote' or g.paused_at is not null or now() < nm_private.vote_deadline(g) then return false; end if;
  perform nm_private.close_vote(g);
  return true;
end
$$;

create or replace function public.nm_host_close_vote(p_host_token text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  g public.games := nm_private.host_game(p_host_token);
begin
  if g.phase <> 'vote' then perform nm_private.fail('bad-phase'); end if;
  perform nm_private.resume(g.id);
  perform nm_private.close_vote(g);
end
$$;

create or replace function public.nm_host_advance(p_host_token text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  g public.games := nm_private.host_game(p_host_token);
  v_next text;
begin
  v_next := case g.phase when 'intro' then 'play' when 'play' then 'discuss' when 'discuss' then 'vote' when 'detention' then 'play' end;
  if v_next is null then perform nm_private.fail('bad-phase'); end if;
  perform nm_private.resume(g.id);
  update public.games
     set phase = v_next, round = case when v_next = 'play' then g.round + 1 else g.round end, phase_started_at = now()
   where id = g.id;
end
$$;

-- Som i 20261230100000_vote_deadline.sql, plus nm:paused under pausen.
create or replace function public.nm_vote(p_token text, p_ballot jsonb)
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
  if g.paused_at is not null then perform nm_private.fail('paused'); end if;
  if now() >= nm_private.vote_deadline(g) then perform nm_private.fail('vote-closed'); end if;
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

-- Rättigheter för de nya RPC:erna (de ändrade behåller sina).
do $$
declare
  f text;
begin
  foreach f in array array[
    'nm_heartbeat(text)',
    'nm_request_rejoin(text, text, text)',
    'nm_rejoin_status(text)',
    'nm_answer_rejoin(text, uuid, boolean)',
    'nm_host_set_paused(text, boolean)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end
$$;
