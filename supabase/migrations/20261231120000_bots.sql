-- Botar (31 dec): värden fyller ut spelet med botar i lobbyn, upp till 16 spelare totalt (3 gäster = högst 13
-- botar). Samma regler som src/net/local-server.ts; testerna i tests/bots.test.ts och supabase/tests/bots.sql.
--
-- - nm_host_set_bots: bara i lobbyn. Lägger till botar ("Bot 1", "Bot 2" …) med var sin utdelad karaktär
--   (nm_private.deal), eller tar bort de senast tillagda. Gäster + botar får vara högst 16.
-- - Botar räknas inte mot de planerade gästerna i nm_join_game, men spelet blir aldrig fler än 16.
-- - En bot har ingen token som någon känner till och går inte att ta över med återanslutning (no-player).
-- - Botar är klara i introt (nm_host_seed), lägger en slumpad oanvänd rad när en omgång börjar
--   (nm_private.place_bot_lines, från nm_host_advance och close_vote) och röstar aldrig: bara gäster som inte
--   sitter häktade räknas som röstberättigade.

alter table public.players add column if not exists is_bot boolean not null default false;

-- --- Hjälpfunktioner ---------------------------------------------------------

-- Varje bot som inte sitter häktad och saknar rad i omgången lägger en slumpad rad som inte redan ligger ute
-- (alla karaktärers första rad är av samma slag, så i ordning skulle botarna lägga likadana rader samtidigt).
create or replace function nm_private.place_bot_lines(p_game uuid) returns void
language plpgsql set search_path = ''
as $$
declare
  g public.games;
  b public.players;
  v_line jsonb;
begin
  select * into g from public.games where id = p_game;
  if g.phase <> 'play' then return; end if;
  for b in select * from public.players
            where game_id = p_game and is_bot and id is distinct from g.detained_id
            order by joined_at, id loop
    continue when exists (select 1 from public.timeline_lines where game_id = p_game and player_id = b.id and round = g.round);
    v_line := null;
    select x.l into v_line
      from public.roles r, jsonb_array_elements(r.role -> 'lines') as x(l)
     where r.player_id = b.id
       and not exists (select 1 from public.timeline_lines t where t.game_id = p_game and t.player_id = b.id and t.line_id = x.l ->> 'id')
     order by random() limit 1;
    continue when v_line is null;
    insert into public.timeline_lines (game_id, player_id, round, line_id, line, position)
    values (p_game, b.id, g.round, v_line ->> 'id', v_line - 'id' - 'isFalse',
            coalesce((select max(position) from public.timeline_lines where game_id = p_game), 0) + 1);
  end loop;
end
$$;

-- Som i 20261231100000_final_vote.sql, men bara gäster röstar, och botarna lägger sin rad när omgången börjar.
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
  select count(*) into v_eligible from public.players where game_id = g.id and not is_bot and id is distinct from g.detained_id;
  select coalesce(jsonb_agg(ballot), '[]'::jsonb) into v_ballots from public.votes where game_id = g.id and round = g.round;
  v_result := nm_private.resolve_vote(v_kind, v_ballots, v_eligible);
  delete from public.votes where game_id = g.id and round = g.round;

  if v_kind = 'final' then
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
    perform nm_private.place_bot_lines(g.id);
  end if;
end
$$;

-- Som i 20261231100000_final_vote.sql, plus isBot per spelare och röstberättigade utan botar.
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
    select count(*) into eligible from public.players where game_id = p_game and not is_bot and id is distinct from g.detained_id;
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
        'ready', p.ready, 'hasSelfie', exists (select 1 from public.selfies s where s.player_id = p.id), 'isBot', p.is_bot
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

revoke all on function nm_private.place_bot_lines(uuid) from public, anon, authenticated;
revoke all on function nm_private.close_vote(public.games) from public, anon, authenticated;
revoke all on function nm_private.snapshot(uuid, uuid) from public, anon, authenticated;

-- --- Lobbyn -------------------------------------------------------------------------

create or replace function public.nm_host_set_bots(p_host_token text, p_count int)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  g public.games := nm_private.host_game(p_host_token);
  v_humans int;
  v_bots int;
  v_slot jsonb;
  v_n int;
begin
  select * into g from public.games where id = g.id for update;
  if g.phase <> 'lobby' then perform nm_private.fail('bad-phase'); end if;
  select count(*) filter (where not is_bot), count(*) filter (where is_bot) into v_humans, v_bots
    from public.players where game_id = g.id;
  if p_count is null or p_count < 0 or v_humans + p_count > 16 then perform nm_private.fail('invalid'); end if;
  if p_count < v_bots then
    delete from public.players where id in (
      select id from public.players where game_id = g.id and is_bot order by joined_at desc, id desc limit v_bots - p_count);
  end if;
  for i in 1..greatest(p_count - v_bots, 0) loop
    v_slot := nm_private.deal(g.id);
    if v_slot is null then perform nm_private.fail('full'); end if;
    v_n := 1;
    while exists (select 1 from public.players where game_id = g.id and lower(name) = 'bot ' || v_n) loop
      v_n := v_n + 1;
    end loop;
    insert into public.players (game_id, token_hash, name, lang, char_id, sticker, ready, is_bot)
    values (g.id, nm_private.hash(nm_private.new_token()), 'Bot ' || v_n, 'sv', v_slot ->> 'charId', v_slot ->> 'sticker', true, true);
  end loop;
end
$$;

-- Som i 20261231100000_final_vote.sql, men botar räknas inte mot de planerade gästerna (högst 16 totalt).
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
  if (select count(*) from public.players where game_id = g.id and not is_bot) >= g.planned_players
     or (select count(*) from public.players where game_id = g.id) >= 16 then
    perform nm_private.fail('full');
  end if;
  v_slot := nm_private.deal(g.id);
  if v_slot is null then perform nm_private.fail('full'); end if;
  insert into public.players (game_id, token_hash, name, lang, char_id, sticker)
  values (g.id, nm_private.hash(v_token), v_name, p_lang, v_slot ->> 'charId', v_slot ->> 'sticker')
  returning id into v_player;
  return jsonb_build_object('gameId', g.id, 'code', g.code, 'playerId', v_player, 'playerToken', v_token);
end
$$;

-- Som i 20261230140000_rejoin_pause.sql, men en bots plats går inte att ta över.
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
  select * into p from public.players where game_id = g.id and not is_bot and lower(name) = lower(v_name);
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

-- --- Start och fasbyten -------------------------------------------------------------

-- Som i 20261231100000_final_vote.sql, men botarna är klara direkt.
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
    update public.players set char_id = a ->> 'charId', sticker = a ->> 'sticker', ready = is_bot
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

-- Som i 20261231100000_final_vote.sql, plus: botarna lägger sin rad när en ny omgång börjar.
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
  perform nm_private.place_bot_lines(g.id);
end
$$;

-- Som i 20261231100000_final_vote.sql, men en bot röstar aldrig (botar har ingen token, detta är ett extra skydd).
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
  if g.detained_id = me.id or me.is_bot then perform nm_private.fail('forbidden'); end if;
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

revoke all on function public.nm_host_set_bots(text, int) from public, anon, authenticated;
grant execute on function public.nm_host_set_bots(text, int) to anon, authenticated;
