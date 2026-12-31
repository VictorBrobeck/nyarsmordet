-- Återanslutning (B21) och paus (B22), migrering 20261230140000_rejoin_pause.sql. Allt rullas tillbaka.
-- Inom en transaktion står now() still, så tid simuleras genom att flytta tidsstämplarna (som tabellägaren).
begin;
create temp table t_s (k text primary key, v jsonb) on commit drop;
grant all on t_s to anon;
set local role anon;
insert into t_s values ('host', public.nm_create_game('Värd', 'sv', 4, 'silvervik', '{"intro":240,"play":60,"discuss":180,"vote":60,"detention":60}', '', '', (select jsonb_agg(jsonb_build_object('charId', 'c' || k, 'sticker', 's' || k)) from generate_series(1, 16) k)));
insert into t_s select 'p' || i, public.nm_join_game((select v ->> 'code' from t_s where k = 'host'), 'Gäst ' || i, 'sv') from generate_series(1, 3) i;

do $$
declare
  code text := (select v ->> 'code' from t_s where k = 'host');
  ht text := (select v ->> 'hostToken' from t_s where k = 'host');
  tok text[] := array(select v ->> 'playerToken' from t_s order by k);
  pid uuid[] := array(select (v ->> 'playerId')::uuid from t_s order by k);
  gid uuid := (select (v ->> 'gameId')::uuid from t_s where k = 'host');
  ticket jsonb;
  s jsonb;
  i int;
begin
  -- tok[1]/pid[1] = värden, 2..4 = Gäst 1..3.
  for i in 1..4 loop
    perform public.nm_host_upload_role(ht, pid[i], jsonb_build_object('charId', 'c' || i, 'role', case when i = 4 then 'murderer' else 'innocent' end,
      'lines', (select jsonb_agg(jsonb_build_object('id', 'L' || i || '-' || n, 'room', 'hall', 'from', 100, 'to', 110, 'text', jsonb_build_object('sv', 'r', 'en', 'l'))) from generate_series(1, 5) n)),
      '{}'::jsonb);
  end loop;
  perform public.nm_host_seed(ht, jsonb_build_object('seed', 't', 'victimId', 'v', 'murdererId', pid[4], 'falseLineIds', '[]'::jsonb,
    'assignments', (select jsonb_agg(jsonb_build_object('playerId', p ->> 'id', 'charId', p ->> 'charId', 'sticker', p ->> 'sticker')) from jsonb_array_elements(public.nm_get_state(tok[1]) -> 'players') p),
    'reveal', '{}'::jsonb));
  perform public.nm_host_advance(ht); -- intro -> play
  perform public.nm_add_line(tok[2], 'L2-1');

  -- En ansluten spelare (nyss hörd av) kan inte kapas.
  begin
    perform public.nm_request_rejoin(code, 'Gäst 1', 'sv');
    raise exception 'FAIL: kapade en ansluten spelare';
  exception when raise_exception then
    if sqlerrm <> 'nm:connected' then raise; end if;
  end;

  -- Gäst 1 har varit borta i 31 s.
  reset role;
  update public.players set last_seen_at = now() - interval '31 seconds' where id = pid[2];
  set local role anon;
  ticket := public.nm_request_rejoin(code, '  gäst 1 ', 'en');
  if (ticket ->> 'playerId')::uuid <> pid[2] or ticket ? 'hostToken' then raise exception 'FAIL: biljett %', ticket; end if;
  if public.nm_rejoin_status(ticket ->> 'playerToken') <> 'pending' then raise exception 'FAIL: inte pending'; end if;
  begin
    perform public.nm_get_state(ticket ->> 'playerToken');
    raise exception 'FAIL: biljetten gällde före godkännandet';
  exception when raise_exception then
    if sqlerrm <> 'nm:forbidden' then raise; end if;
  end;
  s := public.nm_get_state(tok[1]);
  if jsonb_array_length(s -> 'rejoins') <> 1 or (s -> 'rejoins' -> 0 ->> 'playerId')::uuid <> pid[2] or (s -> 'rejoins' -> 0) ? 'token_hash' then
    raise exception 'FAIL: rejoins i tillståndet %', s -> 'rejoins';
  end if;
  -- En gäst får inte släppa in en gäst.
  begin
    perform public.nm_answer_rejoin(tok[3], (ticket ->> 'requestId')::uuid, true);
    raise exception 'FAIL: en gäst släppte in';
  exception when raise_exception then
    if sqlerrm <> 'nm:forbidden' then raise; end if;
  end;
  perform public.nm_answer_rejoin(tok[1], (ticket ->> 'requestId')::uuid, true);
  if public.nm_rejoin_status(ticket ->> 'playerToken') <> 'approved' then raise exception 'FAIL: inte approved'; end if;
  s := public.nm_get_state(ticket ->> 'playerToken');
  if s -> 'game' ->> 'phase' <> 'play' or jsonb_array_length(s -> 'timeline') <> 1 or jsonb_array_length(s -> 'rejoins') <> 0 then
    raise exception 'FAIL: efter återanslutning %', s;
  end if;
  if jsonb_array_length(public.nm_get_role(ticket ->> 'playerToken') -> 'lines') <> 5 then raise exception 'FAIL: rollen'; end if;
  begin
    perform public.nm_get_state(tok[2]);
    raise exception 'FAIL: gamla token gäller fortfarande';
  exception when raise_exception then
    if sqlerrm <> 'nm:forbidden' then raise; end if;
  end;

  -- Kommer den riktiga spelaren tillbaka innan värden svarat går platsen inte att ta.
  reset role;
  update public.players set last_seen_at = now() - interval '31 seconds' where id = pid[3];
  set local role anon;
  ticket := public.nm_request_rejoin(code, 'Gäst 2', 'sv');
  perform public.nm_heartbeat(tok[3]);
  begin
    perform public.nm_answer_rejoin(tok[1], (ticket ->> 'requestId')::uuid, true);
    raise exception 'FAIL: tog en ansluten spelares plats';
  exception when raise_exception then
    if sqlerrm <> 'nm:connected' then raise; end if;
  end;
  perform public.nm_answer_rejoin(tok[1], (ticket ->> 'requestId')::uuid, false);
  begin
    perform public.nm_rejoin_status(ticket ->> 'playerToken');
    raise exception 'FAIL: nekad biljett gäller';
  exception when raise_exception then
    if sqlerrm <> 'nm:forbidden' then raise; end if;
  end;

  -- Okänt namn i ett startat spel.
  begin
    perform public.nm_request_rejoin(code, 'Okänd', 'sv');
    raise exception 'FAIL: okänt namn';
  exception when raise_exception then
    if sqlerrm <> 'nm:no-player' then raise; end if;
  end;

  -- Värden själv: en gäst släpper in, och värdtoken byts.
  reset role;
  update public.players set last_seen_at = now() - interval '31 seconds' where id = pid[1];
  set local role anon;
  ticket := public.nm_request_rejoin(code, 'Värd', 'sv');
  if not ticket ? 'hostToken' then raise exception 'FAIL: ingen ny värdtoken'; end if;
  perform public.nm_answer_rejoin(tok[4], (ticket ->> 'requestId')::uuid, true);
  begin
    perform public.nm_host_advance(ht);
    raise exception 'FAIL: gamla värdtoken gäller';
  exception when raise_exception then
    if sqlerrm <> 'nm:forbidden' then raise; end if;
  end;
  ht := ticket ->> 'hostToken';
  tok[1] := ticket ->> 'playerToken';
  raise notice 'OK: återanslutning kräver godkännande och kapar aldrig en ansluten spelare';

  -- Paus: bara värden; röstningen fryser och får exakt den tid som var kvar.
  begin
    perform public.nm_host_set_paused(tok[3], true);
    raise exception 'FAIL: en gäst pausade';
  exception when raise_exception then
    if sqlerrm <> 'nm:forbidden' then raise; end if;
  end;
  perform public.nm_host_advance(ht); -- play -> discuss
  perform public.nm_host_advance(ht); -- discuss -> vote
  reset role;
  update public.games set phase_started_at = now() - interval '40 seconds' where id = gid; -- 20 s kvar
  set local role anon;
  perform public.nm_host_set_paused(ht, true);
  s := public.nm_get_state(tok[3]);
  if (s -> 'game' ->> 'pausedAt') is null then raise exception 'FAIL: pausedAt saknas'; end if;
  -- Pausen har pågått i 5 minuter, långt efter den ursprungliga 0:00.
  reset role;
  update public.games set paused_at = paused_at - interval '5 minutes', phase_started_at = phase_started_at - interval '5 minutes' where id = gid;
  set local role anon;
  begin
    perform public.nm_vote(tok[3], jsonb_build_object('action', 'detain', 'target', pid[4]));
    raise exception 'FAIL: röst under pausen';
  exception when raise_exception then
    if sqlerrm <> 'nm:paused' then raise; end if;
  end;
  if public.nm_close_vote_if_due(tok[3]) then raise exception 'FAIL: stängde under pausen'; end if;
  perform public.nm_host_set_paused(ht, false);
  s := public.nm_get_state(tok[3]);
  if (s -> 'game' ->> 'pausedAt') is not null then raise exception 'FAIL: fortfarande pausat'; end if;
  if (s -> 'game' ->> 'phaseStartedAt')::bigint + 60000 - (extract(epoch from now()) * 1000)::bigint <> 20000 then
    raise exception 'FAIL: kvar efter pausen % ms', (s -> 'game' ->> 'phaseStartedAt')::bigint + 60000 - (extract(epoch from now()) * 1000)::bigint;
  end if;
  perform public.nm_vote(tok[3], jsonb_build_object('action', 'detain', 'target', pid[4]));
  if public.nm_close_vote_if_due(tok[3]) then raise exception 'FAIL: stängde före den förlängda 0:00'; end if;
  -- 20 s senare: låst, varken mer eller mindre.
  reset role;
  update public.games set phase_started_at = phase_started_at - interval '20 seconds' where id = gid;
  set local role anon;
  begin
    perform public.nm_vote(tok[4], jsonb_build_object('action', 'detain', 'target', pid[3]));
    raise exception 'FAIL: röst efter den förlängda 0:00';
  exception when raise_exception then
    if sqlerrm <> 'nm:vote-closed' then raise; end if;
  end;
  if not public.nm_close_vote_if_due(tok[4]) then raise exception 'FAIL: stängde inte efter 0:00'; end if;
  raise notice 'OK: pausen fryser röstningen och flyttar fram deadline med den pausade tiden';
end $$;

-- Lobbyn går inte att pausa, och anon når inte tabellen.
do $$
declare
  h jsonb := public.nm_create_game('V', 'sv', 4, 'silvervik', '{}'::jsonb, '', '', (select jsonb_agg(jsonb_build_object('charId', 'c' || k, 'sticker', 's' || k)) from generate_series(1, 16) k));
begin
  begin
    perform public.nm_host_set_paused(h ->> 'hostToken', true);
    raise exception 'FAIL: pausade lobbyn';
  exception when raise_exception then
    if sqlerrm <> 'nm:bad-phase' then raise; end if;
  end;
  begin
    perform 1 from public.rejoin_requests;
    raise exception 'FAIL: anon läste rejoin_requests';
  exception when insufficient_privilege then
    null;
  end;
  raise notice 'OK: lobbyn pausas inte och rejoin_requests är stängd för anon';
end $$;
rollback;
