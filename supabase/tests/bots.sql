-- Migrering 20261231120000_bots.sql: värden fyller ut med botar (högst 16 totalt), botarna är klara direkt,
-- lägger sin rad när en omgång börjar, röstar inte och går inte att ta över. Allt rullas tillbaka.
begin;
create temp table t_b (k text primary key, v jsonb) on commit drop;
grant all on t_b to anon;
set local role anon;

insert into t_b values ('host', public.nm_create_game('Värd', 'sv', 4, 'silvervik', '{"play":60,"discuss":180,"vote":60}', '', '',
  (select jsonb_agg(jsonb_build_object('charId', 'c' || k, 'sticker', 's' || k)) from generate_series(1, 20) k)));
insert into t_b select 'p' || i, public.nm_join_game((select v ->> 'code' from t_b where k = 'host'), 'Gäst ' || i, 'sv') from generate_series(1, 2) i;

do $$
declare
  ht text := (select v ->> 'hostToken' from t_b where k = 'host');
  code text := (select v ->> 'code' from t_b where k = 'host');
  tok text[] := array(select v ->> 'playerToken' from t_b order by k);
  s jsonb;
  bots uuid[];
  b uuid;
  p jsonb;
  i int;
begin
  -- 3 gäster: högst 13 botar.
  begin
    perform public.nm_host_set_bots(ht, 14);
    raise exception 'FAIL: 14 botar';
  exception when raise_exception then
    if sqlerrm <> 'nm:invalid' then raise; end if;
  end;
  begin
    perform public.nm_host_set_bots(tok[2], 2);
    raise exception 'FAIL: gäst lade till botar';
  exception when raise_exception then
    if sqlerrm <> 'nm:forbidden' then raise; end if;
  end;
  perform public.nm_host_set_bots(ht, 13);
  s := public.nm_get_state(tok[1]);
  if jsonb_array_length(s -> 'players') <> 16 then raise exception 'FAIL: inte 16 spelare'; end if;
  if (select count(*) from jsonb_array_elements(s -> 'players') x where (x ->> 'isBot')::boolean) <> 13 then raise exception 'FAIL: inte 13 botar'; end if;
  if (select count(distinct x ->> 'sticker') from jsonb_array_elements(s -> 'players') x) <> 16 then raise exception 'FAIL: dubbla kännetecken'; end if;
  -- Fullt: ingen fler gäst trots att bara 3 av 4 planerade gäster är med.
  begin
    perform public.nm_join_game(code, 'Sen', 'sv');
    raise exception 'FAIL: 17 spelare';
  exception when raise_exception then
    if sqlerrm <> 'nm:full' then raise; end if;
  end;
  perform public.nm_host_set_bots(ht, 1);
  -- 3 gäster + 1 bot: en planerad gäst till ryms, botar räknas inte mot de planerade.
  perform public.nm_join_game(code, 'Sen', 'sv');
  perform public.nm_host_set_bots(ht, 2);
  -- En bots namn går inte att ta över.
  begin
    perform public.nm_request_rejoin(code, 'Bot 1', 'sv');
    raise exception 'FAIL: tog över en bot';
  exception when raise_exception then
    if sqlerrm <> 'nm:no-player' then raise; end if;
  end;
  raise notice 'OK: botar i lobbyn';

  s := public.nm_get_state(tok[1]);
  bots := array(select (x ->> 'id')::uuid from jsonb_array_elements(s -> 'players') x where (x ->> 'isBot')::boolean);
  i := 0;
  for p in select * from jsonb_array_elements(s -> 'players') loop
    i := i + 1;
    perform public.nm_host_upload_role(ht, (p ->> 'id')::uuid, jsonb_build_object('charId', p ->> 'charId', 'role', case when i = 1 then 'murderer' else 'innocent' end,
      'lines', (select jsonb_agg(jsonb_build_object('id', 'L' || i || '-' || n, 'room', 'hall', 'from', n, 'to', n + 5, 'text', jsonb_build_object('sv', 'r' || n, 'en', 'l' || n))) from generate_series(1, 5) n)),
      '{}'::jsonb);
  end loop;
  perform public.nm_host_seed(ht, jsonb_build_object('seed', 't', 'victimId', 'v', 'murdererId', (s -> 'players' -> 0 ->> 'id'), 'falseLineIds', '[]'::jsonb,
    'assignments', (select jsonb_agg(jsonb_build_object('playerId', x ->> 'id', 'charId', x ->> 'charId', 'sticker', x ->> 'sticker')) from jsonb_array_elements(s -> 'players') x),
    'reveal', '{}'::jsonb));
  s := public.nm_get_state(tok[1]);
  if exists (select 1 from jsonb_array_elements(s -> 'players') x where (x ->> 'isBot')::boolean <> (x ->> 'ready')::boolean) then
    raise exception 'FAIL: bara botarna ska vara klara %', s -> 'players';
  end if;

  perform public.nm_host_advance(ht); -- intro -> play, omgång 1
  s := public.nm_get_state(tok[1]);
  foreach b in array bots loop
    if (select count(*) from jsonb_array_elements(s -> 'timeline') e where (e ->> 'playerId')::uuid = b and (e ->> 'round')::int = 1) <> 1 then
      raise exception 'FAIL: boten la ingen rad i omgång 1';
    end if;
  end loop;
  if exists (select 1 from jsonb_array_elements(s -> 'timeline') e where e -> 'line' ? 'id' or e -> 'line' ? 'isFalse') then
    raise exception 'FAIL: metadata i botens rad';
  end if;
  perform public.nm_host_advance(ht); perform public.nm_host_advance(ht); -- discuss, vote
  s := public.nm_get_state(tok[1]);
  if (s -> 'vote' ->> 'eligible')::int <> 4 then raise exception 'FAIL: botar räknas som röstberättigade %', s -> 'vote'; end if;
  -- Gästerna häktar bot 2; den lägger ingen rad i omgång 2, bot 1 lägger sin andra rad.
  for i in 1..3 loop
    perform public.nm_vote(tok[i], jsonb_build_object('action', 'detain', 'target', bots[2]));
  end loop;
  perform public.nm_host_close_vote(ht);
  perform public.nm_host_advance(ht); -- detention -> play, omgång 2
  s := public.nm_get_state(tok[1]);
  if (select count(*) from jsonb_array_elements(s -> 'timeline') e where (e ->> 'playerId')::uuid = bots[2] and (e ->> 'round')::int = 2) <> 0 then
    raise exception 'FAIL: häktad bot la en rad';
  end if;
  if (select count(distinct e -> 'line' -> 'text' ->> 'sv') from jsonb_array_elements(s -> 'timeline') e where (e ->> 'playerId')::uuid = bots[1]) <> 2 then
    raise exception 'FAIL: bot 1 la inte två olika rader';
  end if;
  -- Omgång 3 via röstningen (behåll): botarna lägger rad även när close_vote startar omgången.
  perform public.nm_host_advance(ht); perform public.nm_host_advance(ht);
  perform public.nm_host_close_vote(ht);
  s := public.nm_get_state(tok[1]);
  if (s -> 'game' ->> 'round')::int <> 3 or (select count(*) from jsonb_array_elements(s -> 'timeline') e where (e ->> 'playerId')::uuid = bots[1] and (e ->> 'round')::int = 3) <> 1 then
    raise exception 'FAIL: ingen botrad efter röstningen %', s -> 'game';
  end if;
  raise notice 'OK: botar i spelet';
end $$;

rollback;
