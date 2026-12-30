-- Kännetecken väljs i lobbyn (migrering 20261230120000_pick_sticker.sql): först till kvarn, inga dubbletter,
-- värden kan inte ändra ett val, och valet låses när spelet startat. Allt rullas tillbaka.
begin;
create temp table t_s (k text primary key, v jsonb) on commit drop;
grant all on t_s to anon;
set local role anon;
insert into t_s values ('host', public.nm_create_game('Värd', 'sv', 4, 3, 'silvervik', '{"vote":60}'));
insert into t_s select 'p' || i, public.nm_join_game((select v ->> 'code' from t_s where k = 'host'), 'Gäst ' || i, 'sv') from generate_series(1, 3) i;

do $$
declare
  ht text := (select v ->> 'hostToken' from t_s where k = 'host');
  tok text[] := array(select v ->> 'playerToken' from t_s order by k);
  pid uuid[] := array(select (v ->> 'playerId')::uuid from t_s order by k);
  s jsonb;
  i int;
begin
  perform public.nm_pick_sticker(tok[2], 'hog-hatt');
  begin
    perform public.nm_pick_sticker(tok[3], 'hog-hatt');
    raise exception 'FAIL: två fick samma kännetecken';
  exception when raise_exception then
    if sqlerrm <> 'nm:sticker-taken' then raise; end if;
  end;
  begin
    perform public.nm_pick_sticker(tok[3], 'Ogiltigt Id!');
    raise exception 'FAIL: ogiltigt id godtogs';
  exception when raise_exception then
    if sqlerrm <> 'nm:invalid' then raise; end if;
  end;
  perform public.nm_pick_sticker(tok[2], 'hog-hatt'); -- samma val igen går bra
  perform public.nm_pick_sticker(tok[3], 'mustasch');
  perform public.nm_pick_sticker(tok[3], null);       -- ångra
  perform public.nm_pick_sticker(tok[4], 'mustasch'); -- nu ledigt
  s := public.nm_get_state(tok[1]);
  if (select count(*) from jsonb_array_elements(s -> 'players') p where p ->> 'sticker' is not null) <> 2 then
    raise exception 'FAIL: valen syns inte: %', s -> 'players';
  end if;

  for i in 1..4 loop
    perform public.nm_host_upload_role(ht, pid[i], jsonb_build_object('charId', 'c' || i, 'role', case when i = 4 then 'murderer' else 'innocent' end,
      'lines', (select jsonb_agg(jsonb_build_object('id', 'L' || i || '-' || n, 'room', 'hall', 'from', 100, 'to', 110, 'text', jsonb_build_object('sv', 'r', 'en', 'l'))) from generate_series(1, 5) n)),
      '{}'::jsonb);
  end loop;
  -- Värden försöker ge p1 ett annat kännetecken än det valda.
  begin
    perform public.nm_host_seed(ht, jsonb_build_object('seed', 't', 'victimId', 'v', 'murdererId', pid[4], 'falseLineIds', '[]'::jsonb,
      'assignments', jsonb_build_array(
        jsonb_build_object('playerId', pid[1], 'charId', 'c1', 'sticker', 'pipa'),
        jsonb_build_object('playerId', pid[2], 'charId', 'c2', 'sticker', 'cigarr'),
        jsonb_build_object('playerId', pid[3], 'charId', 'c3', 'sticker', 'fjadermask'),
        jsonb_build_object('playerId', pid[4], 'charId', 'c4', 'sticker', 'mustasch')),
      'reveal', '{}'::jsonb));
    raise exception 'FAIL: värden ändrade ett val';
  exception when raise_exception then
    if sqlerrm <> 'nm:invalid' then raise; end if;
  end;
  perform public.nm_host_seed(ht, jsonb_build_object('seed', 't', 'victimId', 'v', 'murdererId', pid[4], 'falseLineIds', '[]'::jsonb,
    'assignments', jsonb_build_array(
      jsonb_build_object('playerId', pid[1], 'charId', 'c1', 'sticker', 'pipa'),
      jsonb_build_object('playerId', pid[2], 'charId', 'c2', 'sticker', 'hog-hatt'),
      jsonb_build_object('playerId', pid[3], 'charId', 'c3', 'sticker', 'fjadermask'),
      jsonb_build_object('playerId', pid[4], 'charId', 'c4', 'sticker', 'mustasch')),
    'reveal', '{}'::jsonb));
  begin
    perform public.nm_pick_sticker(tok[1], 'cigarr');
    raise exception 'FAIL: val efter start';
  exception when raise_exception then
    if sqlerrm <> 'nm:started' then raise; end if;
  end;
  raise notice 'OK: kännetecken väljs först till kvarn och låses';
end $$;
rollback;
