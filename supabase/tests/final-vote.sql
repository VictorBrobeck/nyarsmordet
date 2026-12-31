-- Migrering 20261231100000_final_vote.sql: utdelade karaktärer (punkt 8), platsnamn och adress (punkt 5),
-- alltid 5 omgångar och obligatorisk slutröstning (punkt 1–2), med 0:00-lås och paus. Allt rullas tillbaka.
begin;
create temp table t_s (k text primary key, v jsonb) on commit drop;
grant all on t_s to anon;
set local role anon;

-- Punkt 5: platsnamn och adress trimmas och kontrolleras på servern.
insert into t_s values ('host', public.nm_create_game('Värd', 'sv', 4, 'silvervik', '{"play":60,"discuss":180,"vote":60}',
  '  Villa   Rosendal ', ' Strandvägen 1 ',
  (select jsonb_agg(jsonb_build_object('charId', 'c' || k, 'sticker', 's' || ((k - 1) % 16 + 1))) from generate_series(1, 20) k)));
insert into t_s select 'p' || i, public.nm_join_game((select v ->> 'code' from t_s where k = 'host'), 'Gäst ' || i, 'sv') from generate_series(1, 3) i;

do $$
declare
  pool jsonb := (select jsonb_agg(jsonb_build_object('charId', 'c' || k, 'sticker', 's' || k)) from generate_series(1, 16) k);
  s jsonb;
begin
  s := public.nm_get_state((select v ->> 'playerToken' from t_s where k = 'host'));
  if s -> 'game' ->> 'place' <> 'Villa Rosendal' or s -> 'game' ->> 'address' <> 'Strandvägen 1' then raise exception 'FAIL: plats %', s -> 'game'; end if;
  if (s -> 'game' ->> 'maxRounds')::int <> 5 then raise exception 'FAIL: inte 5 omgångar'; end if;
  -- Punkt 8: alla har fått en karaktär, aldrig två med samma kännetecken.
  if exists (select 1 from jsonb_array_elements(s -> 'players') p where p ->> 'charId' is null or p ->> 'sticker' is null) then
    raise exception 'FAIL: någon saknar karaktär %', s -> 'players';
  end if;
  if (select count(distinct p ->> 'sticker') from jsonb_array_elements(s -> 'players') p) <> 4 then raise exception 'FAIL: dubbla kännetecken'; end if;

  s := public.nm_create_game('V', 'sv', 4, 'silvervik', '{}'::jsonb, '', '   ', pool);
  if public.nm_get_state(s ->> 'playerToken') -> 'game' ->> 'place' is not null then raise exception 'FAIL: tomt platsnamn'; end if;
  begin
    perform public.nm_create_game('V', 'sv', 4, 'silvervik', '{}'::jsonb, repeat('x', 41), '', pool);
    raise exception 'FAIL: för långt platsnamn';
  exception when raise_exception then
    if sqlerrm <> 'nm:invalid' then raise; end if;
  end;
  begin
    perform public.nm_create_game('V', 'sv', 4, 'silvervik', '{}'::jsonb, '', repeat('x', 61), pool);
    raise exception 'FAIL: för lång adress';
  exception when raise_exception then
    if sqlerrm <> 'nm:invalid' then raise; end if;
  end;
  begin
    perform public.nm_create_game('V', 'sv', 4, 'silvervik', '{}'::jsonb, 'Villa' || chr(7), '', pool);
    raise exception 'FAIL: styrtecken i platsnamnet';
  exception when raise_exception then
    if sqlerrm <> 'nm:invalid' then raise; end if;
  end;
  -- För få kännetecken för antalet spelare, eller dubbla karaktärer.
  begin
    perform public.nm_create_game('V', 'sv', 4, 'silvervik', '{}'::jsonb, '', '',
      '[{"charId":"a","sticker":"s1"},{"charId":"b","sticker":"s1"},{"charId":"c","sticker":"s2"},{"charId":"d","sticker":"s3"}]'::jsonb);
    raise exception 'FAIL: för få kännetecken';
  exception when raise_exception then
    if sqlerrm <> 'nm:invalid' then raise; end if;
  end;
  begin
    perform public.nm_create_game('V', 'sv', 4, 'silvervik', '{}'::jsonb, '', '',
      '[{"charId":"a","sticker":"s1"},{"charId":"a","sticker":"s2"},{"charId":"c","sticker":"s3"},{"charId":"d","sticker":"s4"}]'::jsonb);
    raise exception 'FAIL: dubbla karaktärer';
  exception when raise_exception then
    if sqlerrm <> 'nm:invalid' then raise; end if;
  end;
  -- Lobbyvalet finns inte längre.
  if exists (select 1 from pg_proc where proname = 'nm_pick_sticker') then raise exception 'FAIL: nm_pick_sticker finns kvar'; end if;
  raise notice 'OK: plats, adress och utdelade karaktärer';
end $$;

do $$
declare
  ht text := (select v ->> 'hostToken' from t_s where k = 'host');
  tok text[] := array(select v ->> 'playerToken' from t_s order by k);
  pid uuid[] := array(select (v ->> 'playerId')::uuid from t_s order by k);
  dealt jsonb := (select jsonb_agg(jsonb_build_object('playerId', p ->> 'id', 'charId', p ->> 'charId', 'sticker', p ->> 'sticker'))
                    from jsonb_array_elements(public.nm_get_state(tok[1]) -> 'players') p);
  s jsonb;
  i int;
begin
  for i in 1..4 loop
    perform public.nm_host_upload_role(ht, pid[i], jsonb_build_object('charId', 'c' || i, 'role', case when i = 4 then 'murderer' else 'innocent' end,
      'lines', (select jsonb_agg(jsonb_build_object('id', 'L' || i || '-' || n, 'room', 'hall', 'from', 100, 'to', 110, 'text', jsonb_build_object('sv', 'r', 'en', 'l'))) from generate_series(1, 5) n)),
      '{}'::jsonb);
  end loop;
  -- 7 rader nekas nu (bara 5).
  begin
    perform public.nm_host_upload_role(ht, pid[1], jsonb_build_object('charId', 'c1', 'role', 'innocent',
      'lines', (select jsonb_agg(jsonb_build_object('id', 'X' || n)) from generate_series(1, 7) n)), '{}'::jsonb);
    raise exception 'FAIL: 7 rader';
  exception when raise_exception then
    if sqlerrm <> 'nm:invalid' then raise; end if;
  end;
  -- Värden får inte byta en utdelad karaktär.
  begin
    perform public.nm_host_seed(ht, jsonb_build_object('seed', 't', 'victimId', 'v', 'murdererId', pid[4], 'falseLineIds', '[]'::jsonb,
      'assignments', (select jsonb_agg(case when e ->> 'playerId' = pid[1]::text then jsonb_set(e, '{charId}', '"annan"') else e end) from jsonb_array_elements(dealt) e),
      'reveal', '{}'::jsonb));
    raise exception 'FAIL: bytt karaktär';
  exception when raise_exception then
    if sqlerrm <> 'nm:invalid' then raise; end if;
  end;
  perform public.nm_host_seed(ht, jsonb_build_object('seed', 't', 'victimId', 'v', 'murdererId', pid[4], 'falseLineIds', '[]'::jsonb,
    'assignments', dealt, 'reveal', '{}'::jsonb));

  -- Omgång 1–5 utan röster: aldrig avslöjandet, och efter omgång 5 slutröstningen.
  perform public.nm_host_advance(ht); -- intro -> play
  for i in 1..5 loop
    perform public.nm_host_advance(ht); perform public.nm_host_advance(ht);
    s := public.nm_get_state(tok[1]);
    if (i = 1 and s -> 'vote' ->> 'kind' <> 'detain-only') or (i > 1 and s -> 'vote' ->> 'kind' <> 'choice') then
      raise exception 'FAIL: röstsort omgång %: %', i, s -> 'vote';
    end if;
    perform public.nm_host_close_vote(ht);
    if public.nm_get_state(tok[1]) -> 'game' ->> 'phase' = 'reveal' then raise exception 'FAIL: slut i omgång %', i; end if;
  end loop;
  s := public.nm_get_state(tok[1]);
  if s -> 'game' ->> 'phase' <> 'vote' or (s -> 'game' ->> 'round')::int <> 6 or s -> 'vote' ->> 'kind' <> 'final' then raise exception 'FAIL: slutröstning %', s; end if;
  begin
    perform public.nm_host_advance(ht);
    raise exception 'FAIL: värden kunde hoppa över slutröstningen';
  exception when raise_exception then
    if sqlerrm <> 'nm:bad-phase' then raise; end if;
  end;

  -- Paus i slutröstningen: ingen röst och ingen stängning.
  perform public.nm_host_set_paused(ht, true);
  begin
    perform public.nm_vote(tok[1], jsonb_build_object('action', 'convict', 'target', pid[4]));
    raise exception 'FAIL: röst under paus';
  exception when raise_exception then
    if sqlerrm <> 'nm:paused' then raise; end if;
  end;
  if public.nm_close_vote_if_due(tok[2]) then raise exception 'FAIL: stängde under pausen'; end if;
  perform public.nm_host_set_paused(ht, false);

  -- Lika röster: 2 mot 2.
  perform public.nm_vote(tok[1], jsonb_build_object('action', 'convict', 'target', pid[4]));
  perform public.nm_vote(tok[2], jsonb_build_object('action', 'convict', 'target', pid[4]));
  perform public.nm_vote(tok[3], jsonb_build_object('action', 'convict', 'target', pid[1]));
  perform public.nm_vote(tok[4], jsonb_build_object('action', 'convict', 'target', pid[1]));
  if public.nm_close_vote_if_due(tok[2]) then raise exception 'FAIL: stängde före 0:00'; end if;

  -- 0:00: rösterna låses, vem som helst stänger.
  reset role;
  update public.games set phase_started_at = now() - interval '61 seconds' where id = (s -> 'game' ->> 'id')::uuid;
  set local role anon;
  begin
    perform public.nm_vote(tok[3], jsonb_build_object('action', 'convict', 'target', pid[4]));
    raise exception 'FAIL: röst efter 0:00';
  exception when raise_exception then
    if sqlerrm <> 'nm:vote-closed' then raise; end if;
  end;
  if not public.nm_close_vote_if_due(tok[3]) then raise exception 'FAIL: stängdes inte efter 0:00'; end if;
  s := public.nm_get_state(tok[1]);
  if s -> 'game' ->> 'phase' <> 'reveal' or s -> 'game' ->> 'outcome' <> 'murderer' or s -> 'game' ->> 'convictedId' is not null
     or s -> 'game' -> 'lastResult' ->> 'kind' <> 'undecided' then
    raise exception 'FAIL: lika röster %', s -> 'game';
  end if;
  raise notice 'OK: 5 omgångar, slutröstning, lika = mördaren, paus och 0:00-lås';
end $$;
rollback;
