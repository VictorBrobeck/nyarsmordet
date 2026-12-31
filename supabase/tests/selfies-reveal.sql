-- Selfies raderas på servern när spelet når avslöjandet (migrering 20261230150000_selfies_gone_at_reveal.sql).
begin;
create temp table t_s (k text primary key, v jsonb) on commit drop;
grant all on t_s to anon;
set local role anon;
insert into t_s values ('host', public.nm_create_game('Värd', 'sv', 4, 'silvervik', '{"intro":240,"play":60,"discuss":180,"vote":60,"detention":60}', '', '', (select jsonb_agg(jsonb_build_object('charId', 'c' || k, 'sticker', 's' || k)) from generate_series(1, 16) k)));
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
  for i in 1..4 loop
    perform public.nm_upload_selfie(tok[i], 'data:image/jpeg;base64,AAAA');
  end loop;
  -- Omgång 1–5 utan röster, sedan slutröstningen utan röster (lika = mördaren vinner) -> avslöjandet.
  perform public.nm_host_advance(ht); perform public.nm_host_advance(ht); perform public.nm_host_advance(ht);
  perform public.nm_host_close_vote(ht);
  if (select count(*) from jsonb_object_keys(public.nm_get_selfies(tok[1]))) <> 4 then raise exception 'FAIL: selfies borta för tidigt'; end if;
  for i in 2..5 loop
    perform public.nm_host_advance(ht); perform public.nm_host_advance(ht);
    perform public.nm_host_close_vote(ht);
  end loop;
  if (select count(*) from jsonb_object_keys(public.nm_get_selfies(tok[1]))) <> 4 then raise exception 'FAIL: selfies borta före slutröstningen'; end if;
  perform public.nm_host_close_vote(ht);
  s := public.nm_get_state(tok[1]);
  if s -> 'game' ->> 'phase' <> 'reveal' then raise exception 'FAIL: inte avslöjandet %', s -> 'game' ->> 'phase'; end if;
  if public.nm_get_selfies(tok[1]) <> '{}'::jsonb then raise exception 'FAIL: selfies kvar efter spelet'; end if;
  if exists (select 1 from jsonb_array_elements(s -> 'players') p where (p ->> 'hasSelfie')::boolean) then raise exception 'FAIL: hasSelfie'; end if;
  begin
    perform public.nm_upload_selfie(tok[2], 'data:image/jpeg;base64,AAAA');
    raise exception 'FAIL: uppladdning efter spelet';
  exception when raise_exception then
    if sqlerrm <> 'nm:bad-phase' then raise; end if;
  end;
  raise notice 'OK: inga selfies kvar på servern efter spelet';
end $$;
rollback;
