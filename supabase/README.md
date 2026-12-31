# Supabase för Nyårsmordet

Klienten använder bara `VITE_SUPABASE_URL` och `VITE_SUPABASE_PUBLISHABLE_KEY` (i `.env.local`, ignorerad av git).
Ingen service-nyckel används någonstans i appen.

## Migreringar som ska köras, i denna ordning

| # | Fil | Vad |
|---|---|---|
| 1 | `migrations/20261229120000_init.sql` | Tabeller, RLS (deny-all på allt), hjälpschemat `nm_private`, alla RPC:er `nm_*`, rättigheter, pg_cron-städning om tillägget finns |
| 2 | `migrations/20261229180000_unique_player_names.sql` | Samma namn får inte gå med två gånger (`nm:name-taken`) |
| 3 | `migrations/20261230100000_vote_deadline.sql` | Tidsbegränsad röstning: `nm_vote` vägrar efter 0:00 (`nm:vote-closed`), `nm_close_vote_if_due` (vilken spelare som helst stänger när tiden är ute), `serverNow` i `nm_get_state` |
| 4 | `migrations/20261230110000_five_lines.sql` | `nm_host_upload_role` tar 5–7 rader (5 per spelare, 7 vid 4 spelare) |
| 5 | `migrations/20261230120000_pick_sticker.sql` | Kännetecken väljs i lobbyn: `nm_pick_sticker` (först till kvarn, `nm:sticker-taken`), unikt index per spel, `nm_host_seed` får inte ändra ett val |
| 6 | `migrations/20261230140000_rejoin_pause.sql` | Återanslutning (B21): `nm_heartbeat`, `nm_request_rejoin` (`nm:connected`, `nm:no-player`), `nm_rejoin_status`, `nm_answer_rejoin`, tabellen `rejoin_requests`, `players.last_seen_at`. Paus (B22): `nm_host_set_paused`, `games.paused_at`, `nm_vote` vägrar under paus (`nm:paused`), deadline flyttas fram med pausen. `pausedAt` och `rejoins` i `nm_get_state` |
| 7 | `migrations/20261230150000_selfies_gone_at_reveal.sql` | Selfies raderas när spelet når avslöjandet (B23), trigger på `games` |
| 8 | `migrations/20261231100000_final_vote.sql` | Alltid 5 omgångar och obligatorisk slutröstning, utdelade karaktärer (`nm_private.deal`), platsnamn och adress; ny signatur för `nm_create_game` |
| 9 | `migrations/20261231120000_bots.sql` | Botar: `nm_host_set_bots` (lobbyn, högst 16 spelare totalt), `players.is_bot`, `isBot` i `nm_get_state`. Botar är klara i introt, lägger en slumpad rad när en omgång börjar, röstar inte och går inte att ta över med återanslutning |

Filerna efter den första använder `create or replace`. Kör dem i ordning; redan körda behöver inte köras igen.
Det tidigare utkastet `0001_init.sql` kördes aldrig och är borttaget.

Kör så här (en av):

- **SQL Editor** i Supabase-panelen: klistra in hela `20261229120000_init.sql` och kör.
- **Supabase CLI**: `supabase link --project-ref <ref>` och sedan `supabase db push`.

Efteråt:

1. Kör `tests/rls-smoke.sql` i SQL Editor. Förväntat: bara `NOTICE: OK …`, inget fel. Testet rullar tillbaka allt.
2. **Realtime:** appen använder bara Broadcast och Presence på kanalen `nm:<SPELKOD>` (inga Postgres-ändringar).
   Kontrollera under *Realtime → Settings* att publika kanaler är tillåtna (inte bara privata kanaler).
3. **Städning:** om `pg_cron` är aktiverat (Database → Extensions) innan migreringen körs schemaläggs
   `nm_cleanup_expired()` varje timme. Aktiveras pg_cron efteråt, kör en gång:
   `select cron.schedule('nm-cleanup-expired', '17 * * * *', 'select public.nm_cleanup_expired()');`
   Utan pg_cron: kör `select public.nm_cleanup_expired();` för hand efter festen. Värden raderar också allt
   (inklusive selfies) med *Avsluta spelet* på avslöjandeskärmen.

## Modell i korthet

| Tabell | Innehåll | Nås via |
|---|---|---|
| `games` | kod, värdtoken-hash, fasläge (fas, omgång, nedräkning, häktad, gruppens fönster, resultat), röstsalt | `nm_get_state` (utan hash/salt) |
| `players` | namn, språk, token-hash, karaktär, klistermärke, klar | `nm_get_state` (utan hash) |
| `roles` | rollkort (roll, egna 5 rader, 7 vid 4 spelare) + förberäknade tvingade kort | `nm_get_role` (bara egen roll), `nm_host_ask_detention` |
| `case_secrets` | lösning, falska rad-id, avslöjandet | bara `nm_reveal` i fasen `reveal`, och domen i `nm_host_close_vote` |
| `timeline_lines` | lagda rader (renderade sv/en, utan metadata) + gemensam ordning | `nm_get_state` |
| `votes` | saltad hash av väljaren + röst, per omgång; raderas när omgången räknats | `nm_vote`, räknas av `nm_host_close_vote` |
| `detentions` | fråga (rum + fönster) och tvingat kort | `nm_get_state` |
| `selfies` | JPEG som data-URL (max 120 000 tecken); raderas när spelet når avslöjandet | `nm_upload_selfie`, `nm_get_selfies` |
| `rejoin_requests` | väntande återanslutning: spelare, hash av nya tokens, språk; gäller 10 min | `nm_request_rejoin`, `nm_rejoin_status`, `nm_answer_rejoin` |

Alla RPC:er är `security definer` med `set search_path = ''` och kräver spelarens token (`p_token`) eller
värdens token (`p_host_token`). Tokens är 32 slumpade byte; bara sha256-hashen lagras. Fel returneras som
`nm:<kod>` (t.ex. `nm:forbidden`, `nm:bad-phase`) och översätts i `src/net/supabase.ts`.

## Testa lokalt utan Supabase-projektet

`bash supabase/tests/run-local.sh` startar en tillfällig Postgres 16 i Docker, skapar rollerna `anon` och
`authenticated`, kör migreringen, `rls-smoke.sql`, `flow.sql` (ett helt spel via RPC:erna) och en jämförelse
av röstreglerna i SQL och TypeScript (`vote-parity.ts`), tidsbegränsad röstning (`vote-deadline.sql`), lobbyval
(`pick-sticker.sql`), återanslutning och paus (`rejoin-pause.sql`), selfies vid avslöjandet (`selfies-reveal.sql`) och 12 samtidiga röster från 12 anslutningar (`concurrent-votes.sh`). Rör inte Supabase-projektet.
