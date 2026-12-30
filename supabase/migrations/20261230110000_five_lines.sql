-- Victors testspel 1 (30 dec): 5 iakttagelser per spelare (7 vid exakt 4 spelare, OPEN-QUESTIONS B10).
-- nm_host_upload_role krävde exakt 10 rader; nu 5–7.

create or replace function public.nm_host_upload_role(p_host_token text, p_player uuid, p_role jsonb, p_forced jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  g public.games := nm_private.host_game(p_host_token);
begin
  if g.phase <> 'lobby' then perform nm_private.fail('bad-phase'); end if;
  if not exists (select 1 from public.players where id = p_player and game_id = g.id) then perform nm_private.fail('invalid'); end if;
  if jsonb_typeof(p_role -> 'lines') is distinct from 'array' or jsonb_array_length(p_role -> 'lines') not between 5 and 7
     or jsonb_typeof(p_forced) is distinct from 'object' or octet_length(p_forced::text) > 800000 then
    perform nm_private.fail('invalid');
  end if;
  insert into public.roles (player_id, game_id, role, forced) values (p_player, g.id, p_role, p_forced)
  on conflict (player_id) do update set role = excluded.role, forced = excluded.forced;
end
$$;
