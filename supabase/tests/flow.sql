-- Funktionstest av RPC:erna: ett helt spel med fyra spelare (syntetiska roller), som anon.
-- Körs av supabase/tests/run-local.sh mot en tillfällig Postgres i Docker. Allt rullas tillbaka.
begin;

create temp table t_s (k text primary key, v jsonb) on commit drop;
grant all on t_s to anon;
set local role anon;

insert into t_s values ('host', public.nm_create_game('Värd', 'sv', 4, 'silvervik', '{"play":60,"discuss":180}', '', '', (select jsonb_agg(jsonb_build_object('charId', 'c' || k, 'sticker', 's' || k)) from generate_series(1, 16) k)));
insert into t_s select 'p' || i, public.nm_join_game((select v ->> 'code' from t_s where k = 'host'), '  Gäst   ' || i, 'en')
  from generate_series(1, 3) i;

do $$
declare
  ht text := (select v ->> 'hostToken' from t_s where k = 'host');
  tok text[] := array(select v ->> 'playerToken' from t_s order by k);       -- host, p1, p2, p3
  pid uuid[] := array(select (v ->> 'playerId')::uuid from t_s order by k);
  s jsonb;
  r jsonb;
  i int;
  entries uuid[];
begin
  -- Full lobby.
  begin
    perform public.nm_join_game((select v ->> 'code' from t_s where k = 'host'), 'Femte', 'sv');
    raise exception 'FAIL: femte spelaren kom in';
  exception when raise_exception then
    if sqlerrm <> 'nm:full' then raise; end if;
  end;
  s := public.nm_get_state(tok[2]);
  if s -> 'players' -> 1 ->> 'name' <> 'Gäst 1' then raise exception 'FAIL: namnet tvättades inte: %', s -> 'players'; end if;

  -- Värden laddar upp roller (spelare 4 = mördaren) och fallet.
  for i in 1..4 loop
    perform public.nm_host_upload_role(ht, pid[i],
      jsonb_build_object('charId', 'c' || i, 'role', case when i = 4 then 'murderer' else 'innocent' end,
        'lines', (select jsonb_agg(jsonb_build_object('id', 'L' || i || '-' || n, 'room', 'hall', 'from', 100, 'to', 110,
                                                      'text', jsonb_build_object('sv', 'rad ' || n, 'en', 'line ' || n))
                                   || case when i = 4 and n = 1 then '{"isFalse":true}'::jsonb else '{}'::jsonb end)
                  from generate_series(1, 5) n)),
      jsonb_build_object('hall|100|115', jsonb_build_array(
        jsonb_build_object('t', 'amb-1', 'text', jsonb_build_object('sv', 'kort A', 'en', 'card A')),
        jsonb_build_object('t', 'amb-2', 'text', jsonb_build_object('sv', 'kort B', 'en', 'card B')))));
  end loop;
  if public.nm_get_role(tok[2]) is not null then raise exception 'FAIL: roll synlig i lobbyn'; end if;
  perform public.nm_host_seed(ht, jsonb_build_object(
    'seed', 'test', 'victimId', 'v1', 'murdererId', pid[4], 'falseLineIds', jsonb_build_array('L4-1'),
    'assignments', (select jsonb_agg(jsonb_build_object('playerId', p ->> 'id', 'charId', p ->> 'charId', 'sticker', p ->> 'sticker')) from jsonb_array_elements(public.nm_get_state(tok[1]) -> 'players') p),
    'reveal', jsonb_build_object('murdererId', pid[4], 'weaponId', 'w', 'murderRoom', 'hall', 'murderMinute', 105)));

  -- Varje spelare ser bara sin egen roll; mördaren ser sin falska rad.
  r := public.nm_get_role(tok[2]);
  if r ->> 'charId' <> 'c2' or r::text like '%isFalse%' then raise exception 'FAIL: fel roll för p1: %', r; end if;
  r := public.nm_get_role(tok[4]);
  if r ->> 'charId' <> 'c4' or r -> 'lines' -> 0 ->> 'isFalse' <> 'true' then raise exception 'FAIL: mördaren ser inte sin falska rad'; end if;

  perform public.nm_host_advance(ht); -- intro -> play, omgång 1
  for i in 1..4 loop
    perform public.nm_add_line(tok[i], 'L' || i || '-1');
  end loop;
  begin
    perform public.nm_add_line(tok[2], 'L2-2');
    raise exception 'FAIL: två rader i samma omgång';
  exception when raise_exception then
    if sqlerrm <> 'nm:invalid' then raise; end if;
  end;
  perform public.nm_undo_line(tok[2]);
  begin
    perform public.nm_add_line(tok[2], 'L3-5');
    raise exception 'FAIL: kunde lägga någon annans rad';
  exception when raise_exception then
    if sqlerrm <> 'nm:invalid' then raise; end if;
  end;
  perform public.nm_add_line(tok[2], 'L2-2');
  s := public.nm_get_state(tok[3]);
  if jsonb_array_length(s -> 'timeline') <> 4 or s::text like '%isFalse%' or s::text like '%L4-1%' then
    raise exception 'FAIL: tidslinjen: %', s -> 'timeline';
  end if;
  entries := array(select (e ->> 'id')::uuid from jsonb_array_elements(s -> 'timeline') e);
  perform public.nm_reorder(tok[3], array(select entries[k] from generate_series(4, 1, -1) k));
  s := public.nm_get_state(tok[1]);
  if (s -> 'timeline' -> 0 ->> 'id')::uuid <> entries[4] then raise exception 'FAIL: ordningen sparades inte'; end if;
  perform public.nm_set_window(tok[2], 95, 125);

  perform public.nm_host_advance(ht); -- discuss
  perform public.nm_host_advance(ht); -- vote
  perform public.nm_vote(tok[1], jsonb_build_object('action', 'detain', 'target', pid[3]));
  perform public.nm_vote(tok[2], jsonb_build_object('action', 'detain', 'target', pid[2]));
  perform public.nm_vote(tok[2], jsonb_build_object('action', 'detain', 'target', pid[3])); -- ändrad röst, ingen dubbelröst
  perform public.nm_vote(tok[4], jsonb_build_object('action', 'detain', 'target', pid[2]));
  begin
    perform public.nm_vote(tok[1], jsonb_build_object('action', 'convict', 'target', pid[4]));
    raise exception 'FAIL: dom i omgång 1';
  exception when raise_exception then
    if sqlerrm <> 'nm:invalid' then raise; end if;
  end;
  s := public.nm_get_state(tok[2]);
  if (s -> 'vote' ->> 'voted')::int <> 3 or (s -> 'vote' -> 'mine' ->> 'target')::uuid <> pid[3] then
    raise exception 'FAIL: röstläget %', s -> 'vote';
  end if;
  perform public.nm_host_close_vote(ht);
  s := public.nm_get_state(tok[1]);
  if s -> 'game' ->> 'phase' <> 'detention' or (s -> 'game' ->> 'detainedId')::uuid <> pid[3] then
    raise exception 'FAIL: häktningen %', s -> 'game';
  end if;

  perform public.nm_host_ask_detention(ht, 'hall', 100, 115);
  s := public.nm_get_state(tok[2]);
  if s -> 'game' -> 'detention' -> 'card' ->> 'sv' <> 'kort A' then raise exception 'FAIL: tvingat kort %', s -> 'game' -> 'detention'; end if;

  perform public.nm_host_advance(ht); -- omgång 2
  begin
    perform public.nm_add_line(tok[3], 'L3-2');
    raise exception 'FAIL: den häktade kunde lägga en rad';
  exception when raise_exception then
    if sqlerrm <> 'nm:forbidden' then raise; end if;
  end;
  perform public.nm_host_advance(ht);
  perform public.nm_host_advance(ht); -- vote: häkta annan / behåll
  perform public.nm_vote(tok[1], jsonb_build_object('action', 'keep'));
  perform public.nm_vote(tok[2], jsonb_build_object('action', 'keep'));
  begin
    perform public.nm_vote(tok[3], jsonb_build_object('action', 'keep'));
    raise exception 'FAIL: den häktade kunde rösta';
  exception when raise_exception then
    if sqlerrm <> 'nm:forbidden' then raise; end if;
  end;
  perform public.nm_host_close_vote(ht);
  s := public.nm_get_state(tok[1]);
  if s -> 'game' ->> 'phase' <> 'play' or (s -> 'game' ->> 'round')::int <> 3 then raise exception 'FAIL: behåll %', s -> 'game'; end if;

  -- Omgång 3–5: ingen dom mitt i spelet; efter omgång 5 kommer slutröstningen (round = 6, kind = final).
  for i in 3..5 loop
    perform public.nm_host_advance(ht);
    perform public.nm_host_advance(ht);
    begin
      perform public.nm_vote(tok[1], jsonb_build_object('action', 'convict', 'target', pid[4]));
      raise exception 'FAIL: dom i omgång %', i;
    exception when raise_exception then
      if sqlerrm <> 'nm:invalid' then raise; end if;
    end;
    perform public.nm_host_close_vote(ht);
    s := public.nm_get_state(tok[1]);
    if s -> 'game' ->> 'phase' = 'reveal' then raise exception 'FAIL: spelet slutade i omgång %', i; end if;
  end loop;
  if s -> 'game' ->> 'phase' <> 'vote' or (s -> 'game' ->> 'round')::int <> 6 or s -> 'vote' ->> 'kind' <> 'final' then
    raise exception 'FAIL: ingen slutröstning %', s;
  end if;

  -- Slutröstningen: flest röster döms (2 av 3, ingen majoritet krävs), den häktade röstar inte.
  begin
    perform public.nm_vote(tok[3], jsonb_build_object('action', 'convict', 'target', pid[4]));
    raise exception 'FAIL: den häktade röstade i slutröstningen';
  exception when raise_exception then
    if sqlerrm <> 'nm:forbidden' then raise; end if;
  end;
  begin
    perform public.nm_vote(tok[1], jsonb_build_object('action', 'detain', 'target', pid[4]));
    raise exception 'FAIL: häktning i slutröstningen';
  exception when raise_exception then
    if sqlerrm <> 'nm:invalid' then raise; end if;
  end;
  perform public.nm_vote(tok[1], jsonb_build_object('action', 'convict', 'target', pid[4]));
  perform public.nm_vote(tok[2], jsonb_build_object('action', 'convict', 'target', pid[4]));
  perform public.nm_vote(tok[4], jsonb_build_object('action', 'convict', 'target', pid[1]));
  perform public.nm_host_close_vote(ht);
  s := public.nm_get_state(tok[1]);
  if s -> 'game' ->> 'phase' <> 'reveal' or s -> 'game' ->> 'outcome' <> 'group' or (s -> 'game' ->> 'convictedId')::uuid <> pid[4] then
    raise exception 'FAIL: domen %', s -> 'game';
  end if;

  r := public.nm_reveal(tok[3]);
  if (r ->> 'murdererId')::uuid <> pid[4] or jsonb_array_length(r -> 'falseEntryIds') <> 1 then raise exception 'FAIL: avslöjandet %', r; end if;
  raise notice 'OK: hela spelflödet fungerar via RPC:erna';
end
$$;

-- Selfies och avslutning i ett nytt spel.
insert into t_s values ('h2', public.nm_create_game('Värd 2', 'en', 4, 'silvervik', '{}', '', '', (select jsonb_agg(jsonb_build_object('charId', 'c' || k, 'sticker', 's' || k)) from generate_series(1, 16) k)));
do $$
declare
  t text := (select v ->> 'playerToken' from t_s where k = 'h2');
begin
  perform public.nm_upload_selfie(t, 'data:image/jpeg;base64,/9j/AAAA');
  if public.nm_get_selfies(t) ->> (select v ->> 'playerId' from t_s where k = 'h2') is null then raise exception 'FAIL: selfie'; end if;
  begin
    perform public.nm_upload_selfie(t, 'data:image/png;base64,AAAA');
    raise exception 'FAIL: PNG accepterades';
  exception when raise_exception then
    if sqlerrm <> 'nm:invalid' then raise; end if;
  end;
  perform public.nm_host_end_game((select v ->> 'hostToken' from t_s where k = 'h2'));
  begin
    perform public.nm_get_selfies(t);
    raise exception 'FAIL: spelet fanns kvar efter end_game';
  exception when raise_exception then
    if sqlerrm <> 'nm:forbidden' then raise; end if;
  end;
  raise notice 'OK: selfies och avslutning';
end
$$;

rollback;
