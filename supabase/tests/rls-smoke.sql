-- Röktest: anon kan inte läsa eller skriva tabellerna direkt (bl.a. roles och case_secrets med lösningen),
-- inte anropa hjälpfunktionerna och inte få lösningen före avslöjandet.
-- Kör efter migreringen, i SQL Editor eller med psql. Allt rullas tillbaka.
-- Förväntat: bara NOTICE-rader med "OK", inget "FAIL" och inget fel.
begin;

create temp table t_s (k text primary key, v jsonb) on commit drop;
grant all on t_s to anon;
set local role anon;

-- Ett spel med fyra spelare, skapat via RPC:erna (som anon).
insert into t_s values ('host', public.nm_create_game('Värd', 'sv', 4, 'silvervik', '{"play":60}', '', '', (select jsonb_agg(jsonb_build_object('charId', 'c' || k, 'sticker', 's' || k)) from generate_series(1, 16) k)));
insert into t_s select 'p' || i, public.nm_join_game((select v ->> 'code' from t_s where k = 'host'), 'Gäst ' || i, 'en')
  from generate_series(1, 3) i;

do $$
declare
  t text;
  r jsonb;
begin
  -- 1. Ingen direkt tabellåtkomst: varken läsa eller ändra.
  foreach t in array array['games', 'players', 'roles', 'case_secrets', 'timeline_lines', 'votes', 'detentions', 'selfies'] loop
    begin
      execute format('select count(*) from public.%I', t);
      raise exception 'FAIL: anon kunde läsa %', t;
    exception when insufficient_privilege then
      raise notice 'OK: anon kan inte läsa %', t;
    end;
    begin
      execute format('update public.%I set game_id = game_id', t);
      raise exception 'FAIL: anon kunde ändra %', t;
    exception when insufficient_privilege or undefined_column then
      raise notice 'OK: anon kan inte ändra %', t;
    end;
  end loop;

  -- 2. Hjälpfunktionerna (snapshot, röstsalt, räkning) går inte att anropa.
  begin
    perform nm_private.snapshot(null, null);
    raise exception 'FAIL: anon kunde anropa nm_private.snapshot';
  exception when insufficient_privilege then
    raise notice 'OK: anon kan inte anropa nm_private.*';
  end;
  begin
    perform public.nm_cleanup_expired();
    raise exception 'FAIL: anon kunde anropa nm_cleanup_expired';
  exception when insufficient_privilege then
    raise notice 'OK: anon kan inte anropa nm_cleanup_expired';
  end;

  -- 3. Utan giltig token: inget.
  begin
    perform public.nm_get_state('fel-token');
    raise exception 'FAIL: tillstånd utan giltig token';
  exception when raise_exception then
    if sqlerrm <> 'nm:forbidden' then raise; end if;
    raise notice 'OK: fel token avvisas';
  end;

  -- 4. Avslöjandet (lösningen) är stängt före fasen reveal.
  begin
    perform public.nm_reveal((select v ->> 'playerToken' from t_s where k = 'p1'));
    raise exception 'FAIL: lösningen lämnades ut före avslöjandet';
  exception when raise_exception then
    if sqlerrm <> 'nm:bad-phase' then raise; end if;
    raise notice 'OK: nm_reveal stängt före avslöjandet';
  end;

  -- 5. Tillståndet som spelarna ser innehåller inga roller, tokens eller hemligheter.
  r := public.nm_get_state((select v ->> 'playerToken' from t_s where k = 'p1'));
  if r::text ~ '(murderer|accomplice|isFalse|token|salt|forced)' then raise exception 'FAIL: tillståndet läcker %', r; end if;
  raise notice 'OK: tillståndet läcker inget';

  -- 6. Värdfunktioner kräver värdtoken.
  begin
    perform public.nm_host_advance((select v ->> 'playerToken' from t_s where k = 'p1'));
    raise exception 'FAIL: spelartoken fungerade som värdtoken';
  exception when raise_exception then
    if sqlerrm <> 'nm:forbidden' then raise; end if;
    raise notice 'OK: värdfunktioner kräver värdtoken';
  end;
end
$$;

rollback;
