-- Victors testspel 1 (30 dec): i lobbyn väljer varje spelare själv sitt kännetecken (ett av klistermärkena).
-- Först till kvarn: valet låses på servern (spelraden låses, unikt index per spel), inga dubbletter.
-- Varje kännetecken hör till en fast karaktär i världen (src/engine/world.ts selectableCharacters), och
-- värdens klient genererar fallet för just de valda karaktärerna. nm_host_seed får inte ändra ett val.

create unique index if not exists players_game_sticker_uniq on public.players (game_id, sticker) where sticker is not null;

-- p_sticker null = ångra valet.
create or replace function public.nm_pick_sticker(p_token text, p_sticker text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me public.players := nm_private.me(p_token);
  g public.games;
begin
  if p_sticker is not null and p_sticker !~ '^[a-z0-9-]{1,40}$' then perform nm_private.fail('invalid'); end if;
  select * into g from public.games where id = me.game_id for update;
  if g.phase <> 'lobby' then perform nm_private.fail('started'); end if;
  if p_sticker is not null and exists (select 1 from public.players where game_id = g.id and sticker = p_sticker and id <> me.id) then
    perform nm_private.fail('sticker-taken');
  end if;
  update public.players set sticker = p_sticker where id = me.id;
end
$$;

-- Som i init, plus: en spelare som valt kännetecken måste få just det.
create or replace function public.nm_host_seed(p_host_token text, p_payload jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  g public.games := nm_private.host_game(p_host_token);
  n int;
  a jsonb;
begin
  if g.phase <> 'lobby' then perform nm_private.fail('bad-phase'); end if;
  select count(*) into n from public.players where game_id = g.id;
  if n < 4 or (select count(*) from public.roles where game_id = g.id) <> n
     or jsonb_array_length(p_payload -> 'assignments') <> n then
    perform nm_private.fail('invalid');
  end if;
  for a in select * from jsonb_array_elements(p_payload -> 'assignments') loop
    update public.players set char_id = a ->> 'charId', sticker = a ->> 'sticker', ready = false
     where id = (a ->> 'playerId')::uuid and game_id = g.id and (sticker is null or sticker = a ->> 'sticker');
    if not found then perform nm_private.fail('invalid'); end if;
  end loop;
  if not exists (select 1 from public.players where id = (p_payload ->> 'murdererId')::uuid and game_id = g.id) then
    perform nm_private.fail('invalid');
  end if;
  insert into public.case_secrets (game_id, seed, murderer_id, false_line_ids, reveal)
  values (g.id, coalesce(p_payload ->> 'seed', ''), (p_payload ->> 'murdererId')::uuid,
          coalesce(array(select jsonb_array_elements_text(p_payload -> 'falseLineIds')), '{}'), p_payload -> 'reveal');
  update public.games set phase = 'intro', victim_id = p_payload ->> 'victimId', started_at = now(), phase_started_at = now()
   where id = g.id;
end
$$;

revoke all on function public.nm_pick_sticker(text, text) from public, anon, authenticated;
grant execute on function public.nm_pick_sticker(text, text) to anon, authenticated;
