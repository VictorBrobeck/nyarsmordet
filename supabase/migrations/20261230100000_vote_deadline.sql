-- Victors testspel 1 (30 dec): röstningen är tidsbegränsad och låses av SERVERN vid 0:00.
--   * nm_vote vägrar efter röstfasens slut (phase_started_at + durations.vote): nm:vote-closed.
--     Den som missar röstar inte; ingen kan ändra sin röst efter 0:00.
--   * nm_close_vote_if_due får anropas av vilken spelare som helst; den stänger röstningen först när tiden
--     är ute (annars händer ingenting), så spelet går vidare även om värdens mobil har somnat.
--   * nm_host_close_vote finns kvar: värden kan stänga tidigare. Båda använder nm_private.close_vote.
--   * nm_get_state skickar med serverns klocka (serverNow) så att alla mobiler räknar ned mot samma 0:00.
-- Räkningen var inte felet: 12 samtidiga nm_vote ger 12 röster (supabase/tests/concurrent-votes.sh).

create or replace function nm_private.vote_deadline(g public.games) returns timestamptz
language sql stable set search_path = ''
as $$ select g.phase_started_at + make_interval(secs => coalesce((g.durations ->> 'vote')::int, 60)) $$;

-- Räknar och tillämpar röstningen. Anroparen har låst spelraden (for update) och kontrollerat fasen.
create or replace function nm_private.close_vote(g public.games) returns void
language plpgsql set search_path = ''
as $$
declare
  v_kind text := nm_private.vote_kind(g.round, g.max_rounds);
  v_eligible int;
  v_ballots jsonb;
  v_result jsonb;
  v_murderer uuid;
  v_target uuid;
begin
  select murderer_id into v_murderer from public.case_secrets where game_id = g.id;
  select count(*) into v_eligible from public.players where game_id = g.id and id is distinct from g.detained_id;
  select coalesce(jsonb_agg(ballot), '[]'::jsonb) into v_ballots from public.votes where game_id = g.id and round = g.round;
  v_result := nm_private.resolve_vote(v_kind, v_ballots, v_eligible);
  -- Rösterna raderas när omgången räknats; bara resultatet sparas.
  delete from public.votes where game_id = g.id and round = g.round;

  if v_result ->> 'kind' = 'detain' then
    v_target := (v_result ->> 'target')::uuid;
    update public.games set phase = 'detention', detained_id = v_target, last_result = v_result, phase_started_at = now() where id = g.id;
    insert into public.detentions (game_id, round, player_id) values (g.id, g.round, v_target);
  elsif v_result ->> 'kind' = 'convicted' then
    v_target := (v_result ->> 'target')::uuid;
    update public.games
       set phase = 'reveal', convicted_id = v_target, outcome = case when v_target = v_murderer then 'group' else 'murderer' end,
           last_result = v_result, phase_started_at = now()
     where id = g.id;
  elsif g.round >= g.max_rounds then
    update public.games set phase = 'reveal', outcome = 'murderer', last_result = v_result, phase_started_at = now() where id = g.id;
  else
    update public.games set phase = 'play', round = g.round + 1, last_result = v_result, phase_started_at = now() where id = g.id;
  end if;
end
$$;

revoke all on function nm_private.vote_deadline(public.games) from public, anon, authenticated;
revoke all on function nm_private.close_vote(public.games) from public, anon, authenticated;

create or replace function public.nm_host_close_vote(p_host_token text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  g public.games := nm_private.host_game(p_host_token);
begin
  if g.phase <> 'vote' then perform nm_private.fail('bad-phase'); end if;
  perform nm_private.close_vote(g);
end
$$;

-- Vilken spelare som helst: stänger röstningen om tiden är ute. true om den stängdes nu.
create or replace function public.nm_close_vote_if_due(p_token text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  me public.players := nm_private.me(p_token);
  g public.games;
begin
  select * into g from public.games where id = me.game_id for update;
  if g.phase <> 'vote' or now() < nm_private.vote_deadline(g) then return false; end if;
  perform nm_private.close_vote(g);
  return true;
end
$$;

create or replace function public.nm_vote(p_token text, p_ballot jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  me public.players := nm_private.me(p_token);
  g public.games;
  v_kind text;
  v_action text := p_ballot ->> 'action';
  v_target uuid;
  v_ballot jsonb;
begin
  select * into g from public.games where id = me.game_id for update;
  if g.phase <> 'vote' then perform nm_private.fail('bad-phase'); end if;
  if now() >= nm_private.vote_deadline(g) then perform nm_private.fail('vote-closed'); end if;
  if g.detained_id = me.id then perform nm_private.fail('forbidden'); end if;
  v_kind := nm_private.vote_kind(g.round, g.max_rounds);
  if p_ballot ? 'target' then
    begin
      v_target := (p_ballot ->> 'target')::uuid;
    exception when invalid_text_representation then
      perform nm_private.fail('invalid');
    end;
    if not exists (select 1 from public.players where id = v_target and game_id = g.id) then perform nm_private.fail('invalid'); end if;
  end if;
  if v_action = 'keep' and v_kind = 'choice' and v_target is null then
    v_ballot := jsonb_build_object('action', 'keep');
  elsif v_action = 'detain' and v_kind <> 'convict-only' and v_target is not null and v_target is distinct from g.detained_id then
    v_ballot := jsonb_build_object('action', 'detain', 'target', v_target);
  elsif v_action = 'convict' and v_kind <> 'detain-only' and v_target is not null then
    v_ballot := jsonb_build_object('action', 'convict', 'target', v_target);
  else
    perform nm_private.fail('invalid');
  end if;
  insert into public.votes (game_id, round, voter_hash, ballot) values (g.id, g.round, nm_private.voter_hash(g, me.id), v_ballot)
  on conflict (game_id, round, voter_hash) do update set ballot = excluded.ballot;
end
$$;

create or replace function public.nm_get_state(p_token text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  me public.players := nm_private.me(p_token);
begin
  return nm_private.snapshot(me.game_id, me.id) || jsonb_build_object('serverNow', nm_private.ms(clock_timestamp()));
end
$$;

revoke all on function public.nm_close_vote_if_due(text) from public, anon, authenticated;
grant execute on function public.nm_close_vote_if_due(text) to anon, authenticated;
