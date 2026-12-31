-- Förbereder ett spel med 12 spelare i röstfasen (tabellen t_conc håller tokens). Används av concurrent-votes.sh.
create table public.t_conc (k text primary key, v jsonb);
grant all on public.t_conc to anon;
set role anon;
insert into public.t_conc values ('host', public.nm_create_game('Värd', 'sv', 12, 'silvervik', '{"play":60,"discuss":180,"vote":60}', '', '', (select jsonb_agg(jsonb_build_object('charId', 'c' || k, 'sticker', 's' || k)) from generate_series(1, 16) k)));
insert into public.t_conc select 'p' || lpad(i::text, 2, '0'), public.nm_join_game((select v ->> 'code' from public.t_conc where k = 'host'), 'Gäst ' || i, 'sv') from generate_series(1, 11) i;
do $$
declare
  ht text := (select v ->> 'hostToken' from public.t_conc where k = 'host');
  pid uuid[] := array(select (v ->> 'playerId')::uuid from public.t_conc order by k);
  tok text[] := array(select v ->> 'playerToken' from public.t_conc order by k);
  i int;
begin
  for i in 1..12 loop
    perform public.nm_host_upload_role(ht, pid[i], jsonb_build_object('charId', 'c' || i, 'role', case when i = 12 then 'murderer' else 'innocent' end,
      'lines', (select jsonb_agg(jsonb_build_object('id', 'L' || i || '-' || n, 'room', 'hall', 'from', 100, 'to', 110, 'text', jsonb_build_object('sv', 'r', 'en', 'l'))) from generate_series(1, 5) n)),
      '{}'::jsonb);
  end loop;
  perform public.nm_host_seed(ht, jsonb_build_object('seed', 't', 'victimId', 'v', 'murdererId', pid[12], 'falseLineIds', '[]'::jsonb,
    'assignments', (select jsonb_agg(jsonb_build_object('playerId', p ->> 'id', 'charId', p ->> 'charId', 'sticker', p ->> 'sticker')) from jsonb_array_elements(public.nm_get_state(tok[1]) -> 'players') p),
    'reveal', '{}'::jsonb));
  perform public.nm_host_advance(ht); perform public.nm_host_advance(ht); perform public.nm_host_advance(ht);
end $$;
