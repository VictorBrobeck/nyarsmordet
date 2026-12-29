-- Samma namn får inte gå med två gånger i ett spel ("Linn", "LINN", "linn "): clean_name trimmar och slår
-- ihop mellanslag, jämförelsen görs utan skillnad på stora/små bokstäver. Klienten visar nm:name-taken.
create or replace function public.nm_join_game(p_code text, p_name text, p_lang text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  g public.games;
  v_token text := nm_private.new_token();
  v_player uuid;
  v_name text;
  v_code text := upper(btrim(coalesce(p_code, '')));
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
  if (select count(*) from public.players where game_id = g.id) >= g.planned_players then perform nm_private.fail('full'); end if;
  insert into public.players (game_id, token_hash, name, lang) values (g.id, nm_private.hash(v_token), v_name, p_lang)
  returning id into v_player;
  return jsonb_build_object('gameId', g.id, 'code', g.code, 'playerId', v_player, 'playerToken', v_token);
end
$$;
