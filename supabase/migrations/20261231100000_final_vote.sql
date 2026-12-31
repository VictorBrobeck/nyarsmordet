-- Victor 30 dec (16:35–16:37) och 31 dec (00:31): nya regler. Samma regler som src/game/rules.ts och
-- src/net/local-server.ts; testerna i tests/final-vote.test.ts och supabase/tests/final-vote.sql.
--
-- 1. Alltid 5 omgångar, en per iakttagelse, vid alla spelarantal: nm_create_game sätter max_rounds = 5 (värden
--    väljer inte längre) och nm_host_upload_role kräver exakt 5 rader (20261230110000_five_lines.sql tillät 5–7).
-- 2. Obligatorisk slutröstning: omgång 1–5 har bara häktning (omgång 1 häkta, därefter häkta annan / behåll);
--    ingen dom mitt i spelet. Efter omgång 5 (eller häktningen i omgång 5) följer fasen 'vote' med
--    round = max_rounds + 1: slutröstningen (vote_kind 'final'). Alla som inte sitter häktade röstar på en
--    person; flest röster döms (ingen majoritet krävs). Lika eller inga röster: ingen döms och mördaren vinner.
--    Den dömde jämförs med mördaren. Spelet tar bara slut efter slutröstningen. Låsningen vid 0:00
--    (nm_private.vote_deadline) och värdens paus gäller som i alla röstningar.
-- 5. Valfritt platsnamn (högst 40 tecken) och adress (högst 60): trimmas och kontrolleras här, sparas på spelet
--    och skickas i tillståndet. Tomt = null (världens namn / ingen adress). Klienten visar dem som ren text.
-- 8. Spelarna väljer inte karaktär: värden skickar världens karaktärer (id + kännetecken) när spelet skapas, och
--    servern delar ut en ledig på måfå när någon går med (nm_private.deal), aldrig två med samma kännetecken.
--    nm_pick_sticker tas bort; nm_host_seed får inte ändra en utdelad karaktär.

alter table public.games add column if not exists place text check (place is null or char_length(place) between 1 and 40);
alter table public.games add column if not exists address text check (address is null or char_length(address) between 1 and 60);
alter table public.games add column if not exists cast_pool jsonb not null default '[]'::jsonb;

-- --- Hjälpfunktioner ---------------------------------------------------------

-- Valfri fritext: blanktecken slås ihop och trimmas, tomt blir null, för långt eller styrtecken = nm:invalid.
create or replace function nm_private.clean_optional(p text, p_max int) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  n text := btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'));
begin
  if n = '' then return null; end if;
  if char_length(n) > p_max or n ~ '[[:cntrl:]]' then perform nm_private.fail('invalid'); end if;
  return n;
end
$$;

-- En ledig karaktär på måfå ({charId, sticker}) vars kännetecken ingen i spelet har, eller null.
create or replace function nm_private.deal(p_game uuid) returns jsonb
language sql volatile set search_path = ''
as $$
  select e from public.games g, jsonb_array_elements(g.cast_pool) e
   where g.id = p_game
     and not exists (select 1 from public.players p where p.game_id = p_game and p.sticker = e ->> 'sticker')
   order by random() limit 1
$$;

create or replace function nm_private.vote_kind(p_round int, p_max int) returns text
language sql immutable set search_path = ''
as $$ select case when p_round > p_max then 'final' when p_round <= 1 then 'detain-only' else 'choice' end $$;

-- Samma regler som src/game/rules.ts resolveVote.
create or replace function nm_private.resolve_vote(p_kind text, p_ballots jsonb, p_eligible int) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  detain_t text[];
  convict_t text[];
  n_keep int;
  top jsonb;
begin
  select coalesce(array_agg(b ->> 'target') filter (where b ->> 'action' = 'detain'), '{}'),
         coalesce(array_agg(b ->> 'target') filter (where b ->> 'action' = 'convict'), '{}'),
         count(*) filter (where b ->> 'action' = 'keep')
    into detain_t, convict_t, n_keep
    from jsonb_array_elements(coalesce(p_ballots, '[]'::jsonb)) as b;

  if p_kind = 'final' then
    if cardinality(convict_t) = 0 then return jsonb_build_object('kind', 'undecided', 'reason', 'novotes'); end if;
    top := nm_private.unique_top(convict_t);
    if top is null then return jsonb_build_object('kind', 'undecided', 'reason', 'tie'); end if;
    return jsonb_build_object('kind', 'convicted', 'target', top ->> 'target', 'votes', (top ->> 'votes')::int);
  end if;

  if p_kind = 'choice' then
    if cardinality(detain_t) = 0 or n_keep >= cardinality(detain_t) then return jsonb_build_object('kind', 'keep'); end if;
    top := nm_private.unique_top(detain_t);
    if top is null then return jsonb_build_object('kind', 'keep'); end if;
    return jsonb_build_object('kind', 'detain', 'target', top ->> 'target', 'votes', (top ->> 'votes')::int);
  end if;

  if cardinality(detain_t) = 0 then return jsonb_build_object('kind', 'none', 'reason', 'novotes'); end if;
  top := nm_private.unique_top(detain_t);
  if top is null then return jsonb_build_object('kind', 'none', 'reason', 'tie'); end if;
  return jsonb_build_object('kind', 'detain', 'target', top ->> 'target', 'votes', (top ->> 'votes')::int);
end
$$;

-- Räknar och tillämpar röstningen. Anroparen har låst spelraden (for update) och kontrollerat fasen.
create or replace function nm_private.close_vote(g public.games) returns void
language plpgsql set search_path = ''
as $$
declare
  v_kind text := nm_private.vote_kind(g.round, g.max_rounds);
  v_eligible int;
  v_ballots jsonb;
  v_result jsonb;
  v_murderer uuid;
  v_target uuid;
begin
  select murderer_id into v_murderer from public.case_secrets where game_id = g.id;
  select count(*) into v_eligible from public.players where game_id = g.id and id is distinct from g.detained_id;
  select coalesce(jsonb_agg(ballot), '[]'::jsonb) into v_ballots from public.votes where game_id = g.id and round = g.round;
  v_result := nm_private.resolve_vote(v_kind, v_ballots, v_eligible);
  -- Rösterna raderas när omgången räknats; bara resultatet sparas.
  delete from public.votes where game_id = g.id and round = g.round;

  if v_kind = 'final' then
    -- Slutröstningen avgör alltid spelet: dom (rätt = gruppen, fel = mördaren) eller lika = mördaren.
    v_target := case when v_result ->> 'kind' = 'convicted' then (v_result ->> 'target')::uuid end;
    update public.games
       set phase = 'reveal', convicted_id = v_target,
           outcome = case when v_target is not null and v_target = v_murderer then 'group' else 'murderer' end,
           last_result = v_result, phase_started_at = now()
     where id = g.id;
  elsif v_result ->> 'kind' = 'detain' then
    v_target := (v_result ->> 'target')::uuid;
    update public.games set phase = 'detention', detained_id = v_target, last_result = v_result, phase_started_at = now() where id = g.id;
    insert into public.detentions (game_id, round, player_id) values (g.id, g.round, v_target);
  elsif g.round >= g.max_rounds then
    update public.games set phase = 'vote', round = g.round + 1, last_result = v_result, phase_started_at = now() where id = g.id;
  else
    update public.games set phase = 'play', round = g.round + 1, last_result = v_result, phase_started_at = now() where id = g.id;
  end if;
end
$$;

-- Som i 20261230140000_rejoin_pause.sql, plus platsnamn och adress (punkt 5).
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
      'place', g.place, 'address', g.address,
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

revoke all on function nm_private.clean_optional(text, int) from public, anon, authenticated;
revoke all on function nm_private.deal(uuid) from public, anon, authenticated;
revoke all on function nm_private.vote_kind(int, int) from public, anon, authenticated;
revoke all on function nm_private.resolve_vote(text, jsonb, int) from public, anon, authenticated;
revoke all on function nm_private.close_vote(public.games) from public, anon, authenticated;
revoke all on function nm_private.snapshot(uuid, uuid) from public, anon, authenticated;

-- --- Skapa och gå med -------------------------------------------------------------

-- Ny signatur: utan antal omgångar (alltid 5), med platsnamn, adress och karaktärerna servern delar ut.
drop function if exists public.nm_create_game(text, text, int, int, text, jsonb);

create or replace function public.nm_create_game(
  p_name text, p_lang text, p_planned int, p_world text, p_durations jsonb, p_place text, p_address text, p_cast jsonb
)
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
  v_place text := nm_private.clean_optional(p_place, 40);
  v_address text := nm_private.clean_optional(p_address, 60);
  v_slot jsonb;
begin
  if p_lang is null or p_lang not in ('sv', 'en') then perform nm_private.fail('invalid'); end if;
  if p_planned is null or p_planned not between 4 and 16 then perform nm_private.fail('invalid'); end if;
  if p_world is null or p_world !~ '^[a-z0-9-]{1,40}$' then perform nm_private.fail('invalid'); end if;
  if jsonb_typeof(p_durations) is distinct from 'object' or octet_length(p_durations::text) > 400 then perform nm_private.fail('invalid'); end if;
  -- Karaktärerna: högst 40, giltiga id:n, inga dubbla karaktärer, minst ett kännetecken per planerad spelare.
  if jsonb_typeof(p_cast) is distinct from 'array' or jsonb_array_length(p_cast) not between p_planned and 40 then
    perform nm_private.fail('invalid');
  end if;
  if exists (select 1 from jsonb_array_elements(p_cast) e
              where jsonb_typeof(e) <> 'object' or coalesce(e ->> 'charId', '') !~ '^[a-z0-9-]{1,40}$'
                 or coalesce(e ->> 'sticker', '') !~ '^[a-z0-9-]{1,40}$')
     or (select count(distinct e ->> 'charId') from jsonb_array_elements(p_cast) e) <> jsonb_array_length(p_cast)
     or (select count(distinct e ->> 'sticker') from jsonb_array_elements(p_cast) e) < p_planned then
    perform nm_private.fail('invalid');
  end if;
  for attempt in 1..50 loop
    v_code := '';
    for i in 1..4 loop
      v_code := v_code || substr(letters, 1 + floor(random() * length(letters))::int, 1);
    end loop;
    exit when not exists (select 1 from public.games where code = v_code);
    if attempt = 50 then perform nm_private.fail('invalid'); end if;
  end loop;
  insert into public.games (code, world_id, host_token_hash, max_rounds, planned_players, durations, place, address, cast_pool)
  values (v_code, p_world, nm_private.hash(v_host_token), 5, p_planned, p_durations, v_place, v_address,
          (select jsonb_agg(jsonb_build_object('charId', e ->> 'charId', 'sticker', e ->> 'sticker')) from jsonb_array_elements(p_cast) e))
  returning id into v_game;
  v_slot := nm_private.deal(v_game);
  insert into public.players (game_id, token_hash, name, lang, is_host, char_id, sticker)
  values (v_game, nm_private.hash(v_player_token), v_name, p_lang, true, v_slot ->> 'charId', v_slot ->> 'sticker')
  returning id into v_player;
  return jsonb_build_object('gameId', v_game, 'code', v_code, 'playerId', v_player, 'playerToken', v_player_token, 'hostToken', v_host_token);
end
$$;

-- Som i 20261229180000_unique_player_names.sql, plus: servern delar ut karaktären (spelraden är låst).
create or replace function public.nm_join_game(p_code text, p_name text, p_lang text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  g public.games;
  v_token text := nm_private.new_token();
  v_player uuid;
  v_name text;
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_slot jsonb;
begin
  if v_code !~ '^[A-Z]{4}$' then perform nm_private.fail('bad-code'); end if;
  v_name := nm_private.clean_name(p_name);
  if p_lang is null or p_lang not in ('sv', 'en') then perform nm_private.fail('invalid'); end if;
  select * into g from public.games where code = v_code for update;
  if not found then perform nm_private.fail('not-found'); end if;
  if g.phase <> 'lobby' then perform nm_private.fail('started'); end if;
  if exists (select 1 from public.players where game_id = g.id and lower(name) = lower(v_name)) then
    perform nm_private.fail('name-taken');
  end if;
  if (select count(*) from public.players where game_id = g.id) >= g.planned_players then perform nm_private.fail('full'); end if;
  v_slot := nm_private.deal(g.id);
  if v_slot is null then perform nm_private.fail('full'); end if;
  insert into public.players (game_id, token_hash, name, lang, char_id, sticker)
  values (g.id, nm_private.hash(v_token), v_name, p_lang, v_slot ->> 'charId', v_slot ->> 'sticker')
  returning id into v_player;
  return jsonb_build_object('gameId', g.id, 'code', g.code, 'playerId', v_player, 'playerToken', v_token);
end
$$;

-- Spelarna väljer inte längre kännetecken själva.
drop function if exists public.nm_pick_sticker(text, text);

-- --- Start -------------------------------------------------------------------------

create or replace function public.nm_host_upload_role(p_host_token text, p_player uuid, p_role jsonb, p_forced jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  g public.games := nm_private.host_game(p_host_token);
begin
  if g.phase <> 'lobby' then perform nm_private.fail('bad-phase'); end if;
  if not exists (select 1 from public.players where id = p_player and game_id = g.id) then perform nm_private.fail('invalid'); end if;
  if jsonb_typeof(p_role -> 'lines') is distinct from 'array' or jsonb_array_length(p_role -> 'lines') <> 5
     or jsonb_typeof(p_forced) is distinct from 'object' or octet_length(p_forced::text) > 800000 then
    perform nm_private.fail('invalid');
  end if;
  insert into public.roles (player_id, game_id, role, forced) values (p_player, g.id, p_role, p_forced)
  on conflict (player_id) do update set role = excluded.role, forced = excluded.forced;
end
$$;

-- Som i 20261230120000_pick_sticker.sql, men nu: den utdelade karaktären och dess kännetecken får inte ändras.
create or replace function public.nm_host_seed(p_host_token text, p_payload jsonb)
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
     where id = (a ->> 'playerId')::uuid and game_id = g.id
       and (char_id is null or char_id = a ->> 'charId') and (sticker is null or sticker = a ->> 'sticker');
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

-- --- Fasbyten och röstning ---------------------------------------------------------

-- Som i 20261230140000_rejoin_pause.sql, plus: häktningen i sista omgången går vidare till slutröstningen.
create or replace function public.nm_host_advance(p_host_token text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  g public.games := nm_private.host_game(p_host_token);
  v_next text;
begin
  v_next := case g.phase
    when 'intro' then 'play'
    when 'play' then 'discuss'
    when 'discuss' then 'vote'
    when 'detention' then case when g.round >= g.max_rounds then 'vote' else 'play' end
  end;
  if v_next is null then perform nm_private.fail('bad-phase'); end if;
  perform nm_private.resume(g.id);
  update public.games
     set phase = v_next,
         round = case when g.phase in ('intro', 'detention') then g.round + 1 else g.round end,
         phase_started_at = now()
   where id = g.id;
end
$$;

-- Som i 20261230140000_rejoin_pause.sql (paus, 0:00-lås), med de nya valen: "döm" bara i slutröstningen.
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
  elsif v_action = 'detain' and v_kind in ('detain-only', 'choice') and v_target is not null and v_target is distinct from g.detained_id then
    v_ballot := jsonb_build_object('action', 'detain', 'target', v_target);
  elsif v_action = 'convict' and v_kind = 'final' and v_target is not null then
    v_ballot := jsonb_build_object('action', 'convict', 'target', v_target);
  else
    perform nm_private.fail('invalid');
  end if;
  insert into public.votes (game_id, round, voter_hash, ballot) values (g.id, g.round, nm_private.voter_hash(g, me.id), v_ballot)
  on conflict (game_id, round, voter_hash) do update set ballot = excluded.ballot;
end
$$;

revoke all on function public.nm_create_game(text, text, int, text, jsonb, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.nm_create_game(text, text, int, text, jsonb, text, text, jsonb) to anon, authenticated;
