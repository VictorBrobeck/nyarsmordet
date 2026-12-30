-- Victor 13:50 (30 dec): "Bilden sparas bara lokalt" (B23). Selfien finns i profilen på enheten
-- (localStorage) och laddas bara upp för att de andra ska se den under spelet. Hittills låg den kvar i
-- public.selfies tills värden tryckte Avsluta spelet eller städningen efter 12 timmar körde. Nu raderas
-- spelets selfies så fort spelet når avslöjandet (games.phase = 'reveal'); nm_upload_selfie vägrar redan
-- i den fasen. Mobilerna som har spelet öppet visar sina redan hämtade bilder ur minnet.

create or replace function nm_private.drop_selfies_at_reveal() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.selfies where game_id = new.id;
  return null;
end
$$;
revoke all on function nm_private.drop_selfies_at_reveal() from public, anon, authenticated;

drop trigger if exists nm_selfies_gone_at_reveal on public.games;
create trigger nm_selfies_gone_at_reveal
  after update of phase on public.games
  for each row when (new.phase = 'reveal' and old.phase is distinct from 'reveal')
  execute function nm_private.drop_selfies_at_reveal();

-- Spel som redan är slut.
delete from public.selfies s using public.games g where g.id = s.game_id and g.phase = 'reveal';
