-- Nyårsmordet – första schemat (fas 2). SKRIVET MEN INTE KÖRT. Se docs/PLAN.md, avsnitt Backend.
-- Principer:
--   * Alla klienter loggar in anonymt (Supabase anonymous sign-in); auth.uid() identifierar enheten.
--   * Varje spelare läser bara sin egen roll (player_secrets, RLS på auth.uid()).
--   * Lösning och falska markeringar (game_secrets) har ingen select-policy alls; de lämnas ut av
--     reveal_case() först när spelet är i fasen 'reveal'.
--   * Röster är anonyma: ingen kan läsa votes; vote_tally() returnerar bara antal.
--   * Selfies ligger i en privat bucket och raderas av end_game().

create extension if not exists pgcrypto;

create type game_status as enum ('lobby', 'intro', 'playing', 'reveal', 'ended');
create type vote_kind as enum ('detain', 'verdict');

create table games (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z]{4}$'),
  host_uid uuid not null,
  world_id text not null,
  status game_status not null default 'lobby',
  phase text not null default 'lobby',
  round int not null default 0,
  max_rounds int not null default 7 check (max_rounds between 2 and 20),
  config jsonb not null default '{}'::jsonb,
  phase_started_at timestamptz,
  phase_ends_at timestamptz,          -- nedräkningen stannar på 0:00 i klienten; inget låses
  game_started_at timestamptz,
  detained_player uuid,
  verdict jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '12 hours'
);

create table players (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references games(id) on delete cascade,
  auth_uid uuid not null,
  name text not null check (char_length(name) between 1 and 24),
  lang text not null default 'sv' check (lang in ('sv', 'en')),
  char_id text,                       -- karaktären är offentlig (namn och kännetecken syns i raderna); rollen är det inte
  sticker text,
  ready boolean not null default false,
  selfie_path text,
  joined_at timestamptz not null default now(),
  unique (game_id, auth_uid)
);

-- Rollkort + egna 10 rader + förberäknade tvingade kort. Bara ägaren kan läsa.
create table player_secrets (
  player_id uuid primary key references players(id) on delete cascade,
  game_id uuid not null references games(id) on delete cascade,
  role_payload jsonb not null,
  forced_cards jsonb not null
);

-- Lösningen, falska markeringar, offrets tidslinje. Ingen select-policy.
create table game_secrets (
  game_id uuid primary key references games(id) on delete cascade,
  solution jsonb not null,
  line_meta jsonb not null,
  reveal jsonb not null
);

-- Gemensam tidslinje: strukturerade rader (mall-id + parametrar), renderas på läsarens språk.
create table timeline_entries (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references games(id) on delete cascade,
  player_id uuid not null references players(id) on delete cascade,
  round int not null,
  line_id text not null,
  line jsonb not null,                -- utan metadata; kännetecken anges som kännetecken, inte som karaktärs-id
  sort_key double precision not null, -- gruppens egen ordning
  created_at timestamptz not null default now()
);

create table group_window (
  game_id uuid primary key references games(id) on delete cascade,
  from_min int not null,
  to_min int not null check (to_min > from_min),
  updated_at timestamptz not null default now()
);

create table votes (
  game_id uuid not null references games(id) on delete cascade,
  round int not null,
  kind vote_kind not null,
  voter uuid not null references players(id) on delete cascade,
  choice text not null,               -- player-id, 'keep' eller 'none'
  updated_at timestamptz not null default now(),
  primary key (game_id, round, kind, voter)
);

create table detentions (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references games(id) on delete cascade,
  round int not null,
  player_id uuid not null references players(id) on delete cascade,
  room text not null,
  from_min int not null,
  to_min int not null,
  card jsonb,                         -- visas för gruppen; samma form för alla roller
  created_at timestamptz not null default now()
);

-- Hjälpfunktioner ---------------------------------------------------------------

create or replace function is_member(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from players p where p.game_id = g and p.auth_uid = auth.uid());
$$;

create or replace function is_host(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from games where id = g and host_uid = auth.uid());
$$;

create or replace function my_player(g uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from players where game_id = g and auth_uid = auth.uid();
$$;

-- RLS ------------------------------------------------------------------------------

alter table games enable row level security;
alter table players enable row level security;
alter table player_secrets enable row level security;
alter table game_secrets enable row level security;
alter table timeline_entries enable row level security;
alter table group_window enable row level security;
alter table votes enable row level security;
alter table detentions enable row level security;

create policy games_read on games for select using (is_member(id) or host_uid = auth.uid());
create policy players_read on players for select using (is_member(game_id));
create policy secrets_own on player_secrets for select
  using (player_id = my_player(game_id));
-- game_secrets: medvetet inga policyer.
create policy timeline_read on timeline_entries for select using (is_member(game_id));
create policy window_read on group_window for select using (is_member(game_id));
-- votes: medvetet ingen select-policy.
create policy detentions_read on detentions for select using (is_member(game_id));
-- Alla skrivningar sker via RPC:erna nedan (security definer), aldrig direkt.

-- RPC:er -------------------------------------------------------------------------

create or replace function create_game(p_world text, p_name text, p_lang text)
returns table (game_id uuid, code text)
language plpgsql security definer set search_path = public as $$
declare g uuid; c text;
begin
  loop
    c := (select string_agg(substr('ABCDEFGHJKLMNPRSTUVWXYZ', 1 + floor(random() * 23)::int, 1), '') from generate_series(1, 4));
    exit when not exists (select 1 from games where games.code = c and status <> 'ended');
  end loop;
  insert into games (code, host_uid, world_id) values (c, auth.uid(), p_world) returning id into g;
  insert into players (game_id, auth_uid, name, lang) values (g, auth.uid(), p_name, p_lang);
  return query select g, c;
end $$;

create or replace function join_game(p_code text, p_name text, p_lang text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare g uuid; pid uuid;
begin
  select id into g from games where code = upper(p_code) and status = 'lobby' and expires_at > now();
  if g is null then raise exception 'Koden stämmer inte'; end if;
  if (select count(*) from players where game_id = g) >= 16 then raise exception 'Spelet är fullt'; end if;
  insert into players (game_id, auth_uid, name, lang) values (g, auth.uid(), p_name, p_lang)
    on conflict (game_id, auth_uid) do update set name = excluded.name, lang = excluded.lang
    returning id into pid;
  return pid;
end $$;

-- Värden genererar fallet i sin klient och laddar upp det. Klienten behåller bara sin egen roll.
-- p_players: [{player_id, char_id, sticker, role_payload, forced_cards}]
create or replace function host_seed_case(p_game uuid, p_players jsonb, p_solution jsonb, p_meta jsonb, p_reveal jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare item jsonb;
begin
  if not is_host(p_game) then raise exception 'Bara värden'; end if;
  if (select status from games where id = p_game) <> 'lobby' then raise exception 'Spelet har redan startat'; end if;
  for item in select * from jsonb_array_elements(p_players) loop
    update players set char_id = item->>'char_id', sticker = item->>'sticker'
      where id = (item->>'player_id')::uuid and game_id = p_game;
    insert into player_secrets (player_id, game_id, role_payload, forced_cards)
      values ((item->>'player_id')::uuid, p_game, item->'role_payload', item->'forced_cards');
  end loop;
  insert into game_secrets (game_id, solution, line_meta, reveal) values (p_game, p_solution, p_meta, p_reveal);
  update games set status = 'intro', phase = 'intro', game_started_at = now() where id = p_game;
end $$;

create or replace function set_phase(p_game uuid, p_phase text, p_round int, p_seconds int)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_host(p_game) then raise exception 'Bara värden'; end if;
  update games set phase = p_phase, round = p_round, status = 'playing', phase_started_at = now(),
    phase_ends_at = case when p_seconds is null then null else now() + make_interval(secs => p_seconds) end
  where id = p_game;
end $$;

-- Spelaren lägger en av SINA rader; raden kopieras från player_secrets så den inte går att förfalska.
create or replace function add_line(p_game uuid, p_line_id text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare pid uuid := my_player(p_game); l jsonb; r int; eid uuid;
begin
  if pid is null or pid = (select detained_player from games where id = p_game) then raise exception 'Får inte lägga rad nu'; end if;
  select x into l from player_secrets s, jsonb_array_elements(s.role_payload->'lines') x
    where s.player_id = pid and x->>'id' = p_line_id;
  if l is null then raise exception 'Okänd rad'; end if;
  select round into r from games where id = p_game;
  delete from timeline_entries where game_id = p_game and player_id = pid and round = r;  -- en rad per omgång, ångra = byt
  insert into timeline_entries (game_id, player_id, round, line_id, line, sort_key)
    values (p_game, pid, r, p_line_id, l, extract(epoch from now())) returning id into eid;
  return eid;
end $$;

create or replace function set_window(p_game uuid, p_from int, p_to int)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(p_game) then raise exception 'Inte med i spelet'; end if;
  insert into group_window (game_id, from_min, to_min) values (p_game, p_from, p_to)
    on conflict (game_id) do update set from_min = excluded.from_min, to_min = excluded.to_min, updated_at = now();
end $$;

create or replace function cast_vote(p_game uuid, p_kind vote_kind, p_choice text)
returns void
language plpgsql security definer set search_path = public as $$
declare pid uuid := my_player(p_game); r int;
begin
  if pid is null then raise exception 'Inte med i spelet'; end if;
  if p_kind = 'verdict' and pid = (select detained_player from games where id = p_game) then raise exception 'Häktade röstar inte om dom'; end if;
  select round into r from games where id = p_game;
  insert into votes (game_id, round, kind, voter, choice) values (p_game, r, p_kind, pid, p_choice)
    on conflict (game_id, round, kind, voter) do update set choice = excluded.choice, updated_at = now();
end $$;

-- Bara antal: hur många har röstat, och (efter stängning, för värden) antal per val. Aldrig vem som röstade vad.
create or replace function vote_tally(p_game uuid, p_kind vote_kind, p_closed boolean)
returns table (choice text, votes bigint)
language plpgsql security definer set search_path = public as $$
declare r int;
begin
  if not is_member(p_game) then raise exception 'Inte med i spelet'; end if;
  select round into r from games where id = p_game;
  if not p_closed or not is_host(p_game) then
    return query select '*'::text, count(*) from votes v where v.game_id = p_game and v.round = r and v.kind = p_kind;
  else
    return query select v.choice, count(*) from votes v where v.game_id = p_game and v.round = r and v.kind = p_kind group by v.choice;
  end if;
end $$;

-- Häktningsfrågan: kortet väljs ur den häktades förberäknade kort (samma form för alla roller).
create or replace function ask_detention(p_game uuid, p_player uuid, p_room text, p_from int, p_to int, p_card_key text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; r int;
begin
  if not is_host(p_game) then raise exception 'Bara värden'; end if;
  select forced_cards->p_card_key into c from player_secrets where player_id = p_player and game_id = p_game;
  select round into r from games where id = p_game;
  insert into detentions (game_id, round, player_id, room, from_min, to_min, card) values (p_game, r, p_player, p_room, p_from, p_to, c);
  update games set detained_player = p_player where id = p_game;
  return c;
end $$;

create or replace function reveal_case(p_game uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare out jsonb;
begin
  if not is_member(p_game) then raise exception 'Inte med i spelet'; end if;
  if (select status from games where id = p_game) not in ('reveal', 'ended') then raise exception 'Inte avslöjat än'; end if;
  select jsonb_build_object('solution', solution, 'lineMeta', line_meta, 'reveal', reveal) into out from game_secrets where game_id = p_game;
  return out;
end $$;

-- Rensar selfies och hemligheter efter spelet.
create or replace function end_game(p_game uuid)
returns void
language plpgsql security definer set search_path = public, storage as $$
begin
  if not is_host(p_game) then raise exception 'Bara värden'; end if;
  delete from storage.objects where bucket_id = 'selfies' and name like p_game::text || '/%';
  delete from player_secrets where game_id = p_game;
  update players set selfie_path = null where game_id = p_game;
  update games set status = 'ended' where id = p_game;
end $$;

-- Selfies: privat bucket, sökväg <game_id>/<player_id>.jpg ----------------------------

insert into storage.buckets (id, name, public) values ('selfies', 'selfies', false) on conflict do nothing;

create policy selfie_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'selfies'
    and (storage.foldername(name))[1]::uuid in (select game_id from players where auth_uid = auth.uid())
    and split_part(storage.filename(name), '.', 1)::uuid = my_player((storage.foldername(name))[1]::uuid));

create policy selfie_read on storage.objects for select to authenticated
  using (bucket_id = 'selfies' and is_member((storage.foldername(name))[1]::uuid));

-- Realtime: klienterna prenumererar på games, players, timeline_entries, group_window och detentions.
alter publication supabase_realtime add table games, players, timeline_entries, group_window, detentions;
