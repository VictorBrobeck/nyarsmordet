-- Tidsbegränsad röstning (migrering 20261230100000_vote_deadline.sql): efter 0:00 låser servern rösterna,
-- och vilken spelare som helst kan stänga röstningen. Allt rullas tillbaka.
begin;
create temp table t_s (k text primary key, v jsonb) on commit drop;
grant all on t_s to anon;
set local role anon;
insert into t_s values ('host', public.nm_create_game('Värd', 'sv', 4, 'silvervik', '{"play":60,"discuss":180,"vote":60}', '', '', (select jsonb_agg(jsonb_build_object('charId', 'c' || k, 'sticker', 's' || k)) from generate_series(1, 16) k)));
insert into t_s select 'p' || i, public.nm_join_game((select v ->> 'code' from t_s where k = 'host'), 'Gäst ' || i, 'sv') from generate_series(1, 3) i;

do $$
declare
  ht text := (select v ->> 'hostToken' from t_s where k = 'host');
  tok text[] := array(select v ->> 'playerToken' from t_s order by k);
  pid uuid[] := array(select (v ->> 'playerId')::uuid from t_s order by k);
  s jsonb;
  i int;
begin
  for i in 1..4 loop
    perform public.nm_host_upload_role(ht, pid[i], jsonb_build_object('charId', 'c' || i, 'role', case when i = 4 then 'murderer' else 'innocent' end,
      'lines', (select jsonb_agg(jsonb_build_object('id', 'L' || i || '-' || n, 'room', 'hall', 'from', 100, 'to', 110, 'text', jsonb_build_object('sv', 'r', 'en', 'l'))) from generate_series(1, 5) n)),
      '{}'::jsonb);
  end loop;
  perform public.nm_host_seed(ht, jsonb_build_object('seed', 't', 'victimId', 'v', 'murdererId', pid[4], 'falseLineIds', '[]'::jsonb,
    'assignments', (select jsonb_agg(jsonb_build_object('playerId', p ->> 'id', 'charId', p ->> 'charId', 'sticker', p ->> 'sticker')) from jsonb_array_elements(public.nm_get_state(tok[1]) -> 'players') p),
    'reveal', '{}'::jsonb));
  perform public.nm_host_advance(ht); perform public.nm_host_advance(ht); perform public.nm_host_advance(ht);

  s := public.nm_get_state(tok[1]);
  if (s ->> 'serverNow') is null then raise exception 'FAIL: serverNow saknas'; end if;
  perform public.nm_vote(tok[2], jsonb_build_object('action', 'detain', 'target', pid[3]));
  perform public.nm_vote(tok[3], jsonb_build_object('action', 'detain', 'target', pid[3]));
  if public.nm_close_vote_if_due(tok[2]) then raise exception 'FAIL: stängde före 0:00'; end if;

  -- Tiden går ut: flytta fasens start bakåt 61 s (som tabellägaren; anon har inga tabellrättigheter).
  reset role;
  update public.games set phase_started_at = now() - interval '61 seconds' where id = (s -> 'game' ->> 'id')::uuid;
  set local role anon;
  begin
    perform public.nm_vote(tok[4], jsonb_build_object('action', 'detain', 'target', pid[2]));
    raise exception 'FAIL: röst efter 0:00';
  exception when raise_exception then
    if sqlerrm <> 'nm:vote-closed' then raise; end if;
  end;
  begin
    perform public.nm_vote(tok[2], jsonb_build_object('action', 'detain', 'target', pid[1]));
    raise exception 'FAIL: ändrad röst efter 0:00';
  exception when raise_exception then
    if sqlerrm <> 'nm:vote-closed' then raise; end if;
  end;
  if not public.nm_close_vote_if_due(tok[4]) then raise exception 'FAIL: en spelare kunde inte stänga efter 0:00'; end if;
  if public.nm_close_vote_if_due(tok[1]) then raise exception 'FAIL: stängde två gånger'; end if;
  s := public.nm_get_state(tok[1]);
  if s -> 'game' ->> 'phase' <> 'detention' or (s -> 'game' ->> 'detainedId')::uuid <> pid[3] then
    raise exception 'FAIL: efter stängning %', s -> 'game';
  end if;
  raise notice 'OK: röstningen låses vid 0:00 och stängs av vem som helst';
end $$;
rollback;
