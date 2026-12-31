# Nyårsmordet – världsformat (v1)

Världen är **en JSON-fil** som följer `world.schema.json`. Exempel: `world.example.json` (liten, 4 karaktärer). Allt som spelare kan se skrivs som `{ "sv": "...", "en": "..." }`. Id:n är gemener, siffror, `-` och `_` (t.ex. `wine-cellar`). Generatorn tar fram fallet (mördare, offer, vapen, rum, mordtid, rörelser) och skriver alla iakttagelser från mallarna, så världen ska **inte** innehålla något färdigt fall.

## Delar

| Del | Innehåll | Antal (Lekas värld) |
|---|---|---|
| `meta` | `id`, `version`, `title`, `intro`, `partyStart`/`partyEnd` ("21:00"/"01:00", får passera midnatt), valfritt `murderWindow` | 1 |
| `house.rooms[]` | `id`, `name`, `inRoom` ("i köket"/"in the kitchen"), `adjacent[]` (direkta dörrar, symmetriskt), valfritt `hearsFrom[]`, `crowded`, `canBeMurderRoom` | 8–12 |
| `anchors[]` | `id`, `time` "23:45", `label` som substantivfras ("fyrverkerierna"), valfritt `durationMin`, `masksSound` | 4–6 (t.ex. middagsgong, låtbyte, fyrverkerier 23:45, tolvslaget 00:00) |
| `victims[]` | offret (spelas inte): `id`, `name`, `pronoun`, `bio`, `traits[]` | 1–3 |
| `characters[]` | `id`, `name`, `pronoun` ({sv: han/hon/hen, en: he/she/they}), `title`, `bio`, `traits[]` (3–5), `motive`, `secret` | **cirka 20, minst 16** |
| `weapons[]` | `id`, `name` (obestämd: "en ljusstake"), `nameDefinite`, `rooms[]` (var det ligger från början), `sound` ("en dov duns") eller `silent` | 5–7 |
| `props[]` | ofarliga föremål för `{object}`: `id`, `name`, `nameDefinite`, `rooms[]` | 6–10 |
| `timePhrases[]` | hur tider skrivs: `precision` exact/approx/relative, `relation` before/after/during/around, `text` med `{time}` eller `{anchor}` | 6–10 |
| `observationTemplates[]` | `id`, `type`, `text`, `requires[]`, valfritt `personAs` | 3–6 per typ |
| `forcedCardTemplates[]` | `kind` match/none/ambiguous, `text` | 1 match, 2–3 none, 6+ ambiguous |
| `redHerrings[]` | dramatiska men oviktiga händelser: `text`, `rooms[]`, `explanation` (visas vid avslöjandet) | 6–10 |

### Kännetecken (`traits[]`)
`id`, `kind` (**prop** = fysisk fotoprop med klistermärke, clothing = klädsel, accessory = accessoar, voice = röst, scent = doft, other), `label` (kort, för rollkortet: "Hög hatt"), `phrase` (hur det står i en iakttagelse: "någon i hög hatt" / "someone in a top hat"), `sticker` (bara för prop).
**Varje karaktär har exakt ett kännetecken med `kind: "prop"`** – det är Victors fysiska fotoprop och klistermärket som visas först i selfien som "Ditt kännetecken". `sticker` är klistermärkets id = filnamnet utan .svg i Vizors `stickers/` (16 st, t.ex. `hog-hatt`, `mustasch`, `pipa`, `lappar-glans`). Varje id har en signaturfärg `--kt-<id>` i `tokens.css`, som tidslinjen använder för att märka ut kännetecknet. Listan läses från filerna, så använd exakt de id:n som finns där. **Hård regel: i ett och samma spel har alla valda karaktärer OLIKA prop-klistermärken** (Victor har exakt 16 fysiska props, en per spelare). Världen får ha ~20 karaktärer där några delar märke, men generatorn väljer bara karaktärer med unika märken. Världen måste därför ha minst lika många olika prop-märken som max antal spelare (16 för fullt spel); valideringen kontrollerar detta och sätter annars max antal spelare till antalet olika märken. Övriga kännetecken (klädsel, röst, doft) visas som text.

### Motiv och hemlighet
- `motive`: varför karaktären kanske ville döda offret. Skriv `{victim}` i stället för offrets namn så passar texten alla offer.
- `secret.text`: hemligheten som spelaren läser. Ska se ut som mordbevis men handla om något annat.
- `secret.room` + `secret.window` (valfria men önskade): var och när hemligheten gjorde personen "misstänkt". Fönstret kan vara absolut (`"23:20"`) eller relativt ett ankare (`"anchor:fireworks-15"` = 15 min före fyrverkerierna). Generatorn lägger personen där och kan därmed ge 2–3 oskyldiga utan alibi.
- `secret.errand`: vad personen gjorde där, som fras ("gömde ett kuvert").
- `secret.object` (valfritt): id på ett föremål kopplat till hemligheten.
- `secret.revealText`: kort förklaring som visas om hemligheten tvingas fram vid häktning och vid avslöjandet.

### Iakttagelsemallar
`type` är en av: `movement` (rörelse), `presence` (var i ett rum), `sound` (ljud), `lastSeen` (senast sedd), `foundDead` (hittad död), `redHerring` (falskt spår), `objectMissing` (föremål saknas).
Platshållare: `{time}` (ersätts med en `timePhrase`), `{anchor}`, `{room}`, `{room2}`, `{person}` (namn eller kännetecken), `{trait}`, `{object}`, `{sound}`, `{victim}`. Ange vilka mallen kräver i `requires`.
**Viktigt:** håll alla mallar av samma typ ungefär lika långa och neutrala i tonen, eftersom falska rader byggs från samma mallar och inte får gå att känna igen.

### Tvingade kort
Gemensamma för alla roller. `match` visar den sanna raden (`{line}`) med `{room}` och `{window}`. `none` = "inga iakttagelser där". `ambiguous` = sant men tvetydigt (används av mördaren **och** ibland av oskyldiga). Skriv alla med samma längd och stil, och skriv många `ambiguous` så att en dubbelhäktning inte ger ett upprepat mönster.

### Textregler i generatorn
- **`{object}` skrivs alltid i bestämd form** (`nameDefinite`, t.ex. "ljusstaken"/"the candlestick"; saknas den används `name`). Skriv mallarna så att bestämd form passar.
- Första bokstaven i varje färdig rad versaliseras automatiskt (tidsfraserna skrivs med liten bokstav).
- Rumsnamn (`name`, "Köket"/"The kitchen") får liten första bokstav när de står mitt i en mening, på båda språken.
- Ankarfönster tolkas med `^anchor:([a-z0-9_-]+?)([+-]\d+)?# Nyårsmordet – världsformat (v1)

Världen är **en JSON-fil** som följer `world.schema.json`. Exempel: `world.example.json` (liten, 4 karaktärer). Allt som spelare kan se skrivs som `{ "sv": "...", "en": "..." }`. Id:n är gemener, siffror, `-` och `_` (t.ex. `wine-cellar`). Generatorn tar fram fallet (mördare, offer, vapen, rum, mordtid, rörelser) och skriver alla iakttagelser från mallarna, så världen ska **inte** innehålla något färdigt fall.

## Delar

| Del | Innehåll | Antal (Lekas värld) |
|---|---|---|
| `meta` | `id`, `version`, `title`, `intro`, `partyStart`/`partyEnd` ("21:00"/"01:00", får passera midnatt), valfritt `murderWindow` | 1 |
| `house.rooms[]` | `id`, `name`, `inRoom` ("i köket"/"in the kitchen"), `adjacent[]` (direkta dörrar, symmetriskt), valfritt `hearsFrom[]`, `crowded`, `canBeMurderRoom` | 8–12 |
| `anchors[]` | `id`, `time` "23:45", `label` som substantivfras ("fyrverkerierna"), valfritt `durationMin`, `masksSound` | 4–6 (t.ex. middagsgong, låtbyte, fyrverkerier 23:45, tolvslaget 00:00) |
| `victims[]` | offret (spelas inte): `id`, `name`, `pronoun`, `bio`, `traits[]` | 1–3 |
| `characters[]` | `id`, `name`, `pronoun` ({sv: han/hon/hen, en: he/she/they}), `title`, `bio`, `traits[]` (3–5), `motive`, `secret` | **cirka 20, minst 16** |
| `weapons[]` | `id`, `name` (obestämd: "en ljusstake"), `nameDefinite`, `rooms[]` (var det ligger från början), `sound` ("en dov duns") eller `silent` | 5–7 |
| `props[]` | ofarliga föremål för `{object}`: `id`, `name`, `nameDefinite`, `rooms[]` | 6–10 |
| `timePhrases[]` | hur tider skrivs: `precision` exact/approx/relative, `relation` before/after/during/around, `text` med `{time}` eller `{anchor}` | 6–10 |
| `observationTemplates[]` | `id`, `type`, `text`, `requires[]`, valfritt `personAs` | 3–6 per typ |
| `forcedCardTemplates[]` | `kind` match/none/ambiguous, `text` | 1 match, 2–3 none, 6+ ambiguous |
| `redHerrings[]` | dramatiska men oviktiga händelser: `text`, `rooms[]`, `explanation` (visas vid avslöjandet) | 6–10 |

### Kännetecken (`traits[]`)
`id`, `kind` (**prop** = fysisk fotoprop med klistermärke, clothing = klädsel, accessory = accessoar, voice = röst, scent = doft, other), `label` (kort, för rollkortet: "Hög hatt"), `phrase` (hur det står i en iakttagelse: "någon i hög hatt" / "someone in a top hat"), `sticker` (bara för prop).
**Varje karaktär har exakt ett kännetecken med `kind: "prop"`** – det är Victors fysiska fotoprop och klistermärket som visas först i selfien som "Ditt kännetecken". `sticker` är klistermärkets id = filnamnet utan .svg i Vizors `stickers/` (16 st, t.ex. `hog-hatt`, `mustasch`, `pipa`, `lappar-glans`). Varje id har en signaturfärg `--kt-<id>` i `tokens.css`, som tidslinjen använder för att märka ut kännetecknet. Listan läses från filerna, så använd exakt de id:n som finns där. **Hård regel: i ett och samma spel har alla valda karaktärer OLIKA prop-klistermärken** (Victor har exakt 16 fysiska props, en per spelare). Världen får ha ~20 karaktärer där några delar märke, men generatorn väljer bara karaktärer med unika märken. Världen måste därför ha minst lika många olika prop-märken som max antal spelare (16 för fullt spel); valideringen kontrollerar detta och sätter annars max antal spelare till antalet olika märken. Övriga kännetecken (klädsel, röst, doft) visas som text.

### Motiv och hemlighet
- `motive`: varför karaktären kanske ville döda offret. Skriv `{victim}` i stället för offrets namn så passar texten alla offer.
- `secret.text`: hemligheten som spelaren läser. Ska se ut som mordbevis men handla om något annat.
- `secret.room` + `secret.window` (valfria men önskade): var och när hemligheten gjorde personen "misstänkt". Fönstret kan vara absolut (`"23:20"`) eller relativt ett ankare (`"anchor:fireworks-15"` = 15 min före fyrverkerierna). Generatorn lägger personen där och kan därmed ge 2–3 oskyldiga utan alibi.
- `secret.errand`: vad personen gjorde där, som fras ("gömde ett kuvert").
- `secret.object` (valfritt): id på ett föremål kopplat till hemligheten.
- `secret.revealText`: kort förklaring som visas om hemligheten tvingas fram vid häktning och vid avslöjandet.

### Iakttagelsemallar
`type` är en av: `movement` (rörelse), `presence` (var i ett rum), `sound` (ljud), `lastSeen` (senast sedd), `foundDead` (hittad död), `redHerring` (falskt spår), `objectMissing` (föremål saknas).
Platshållare: `{time}` (ersätts med en `timePhrase`), `{anchor}`, `{room}`, `{room2}`, `{person}` (namn eller kännetecken), `{trait}`, `{object}`, `{sound}`, `{victim}`. Ange vilka mallen kräver i `requires`.
**Viktigt:** håll alla mallar av samma typ ungefär lika långa och neutrala i tonen, eftersom falska rader byggs från samma mallar och inte får gå att känna igen.

### Tvingade kort
Gemensamma för alla roller. `match` visar den sanna raden (`{line}`) med `{room}` och `{window}`. `none` = "inga iakttagelser där". `ambiguous` = sant men tvetydigt (används av mördaren **och** ibland av oskyldiga). Skriv alla med samma längd och stil, och skriv många `ambiguous` så att en dubbelhäktning inte ger ett upprepat mönster.

 (t.ex. `anchor:fireworks-15`).

## Ändringar mot det föreslagna formatet, och varför
1. **`victims[]`** – generatorn behöver offrets namn, pronomen och kännetecken för "senast sedd" och "hittad död".
2. **`trait.phrase`** – en etikett som "Monokel" fungerar på rollkortet men inte i en mening; iakttagelser behöver "någon med monokel" med rätt grammatik på båda språken.
3. **`timePhrases[]`** – ungefärliga och relativa tider ("strax efter fyrverkerierna") ska finnas på båda språken och varieras av generatorn.
4. **`weapons[].sound`/`silent`, `nameDefinite`** – ljudiakttagelser vid mordet och "föremål saknas" behöver ljudet och bestämd form.
5. **`props[]`** – `{object}` behöver fler föremål än vapnen, annars pekar varje föremål mot mordet.
6. **`presence`** som extra iakttagelsetyp – den vanligaste byggstenen för alibin och för att motsäga falska rader.
7. **`secret.errand/window/room`** – för att simulera hemliga ärenden minut för minut.
9. **`kind: "prop"` + `sticker` = Vizors klistermärkes-id** – kopplar rollen till fotopropen och färgen `--kt-<id>`; emoji används inte.
8. **`room.inRoom`** – svenska prepositioner varierar (i köket, på terrassen).

Valideringen i appen kontrollerar dessutom det som JSON-schemat inte kan uttrycka: unika id:n, att alla rums-/föremålsreferenser finns, att varje `sticker` finns bland Vizors klistermärken och att det finns minst 16 olika prop-märken.

Validera schemat: `npx ajv-cli validate --spec=draft2020 -s world.schema.json -d world.json`.

## Storyn (`story`, valfri)

Ramen runt spelet (Victor 30–31 dec, OPEN-QUESTIONS B29–B30). All text som rör tidspressen ligger här och ingenstans i appens komponenter, så att storyn kan bytas med bara text (t.ex. en ren ångbåtsstory utan polis).

| Fält | Visas | Exempel (Silvervik) |
|---|---|---|
| `clock.start`, `clock.stepMinutes` | Klockan i omgång 1 och hur mycket den flyttas fram per omgång. Sista omgången och slutröstningen visar `start + (5 − 1) × steg` = `{arrival}`. | `"00:30"`, `15` → 00.30 … 01.30 |
| `intro` | Överst på rollkortet, efter `meta.intro` | "Någon har ringt polisen i Stockholm …" |
| `secretHint` | Under rubriken Hemlighet | "Det här får polisen inte hitta." |
| `clockLabel` | Klockans rubrik | "Klockan på {place}" |
| `arrival` | Under klockan i omgång 1–4 | "Ångbåten lägger till kl. {arrival}" |
| `lastRound` | Under klockan i sista omgången, med visslan | "Ångbåten visslar ute på fjärden – sista omgången" |
| `finalVote.title`, `finalVote.text` | Klockan och kortet i slutröstningen | "Ångbåten lägger till", "Visslan ljuder vid bryggan nedanför {place} …" |
| `signal` | Tillgänglig text för den visuella signalen (visslan) | "Ångbåtsvisslan" |
| `address` | Raden med adressen när värden fyllt i en | "Adress: {address}" |
| `outcome.group`, `outcome.murderer` | Slutraden i avslöjandet | "Polisen för bort den dömda i handbojor …" |

Platshållare: `{place}` (värdens platsnamn, annars `house.name`), `{address}` (värdens adress) och `{arrival}` (klockslaget i sista omgången). `meta.intro` får också använda `{place}`. Texterna visas alltid som ren text.

## Radtypen `objectCarried` (valfri)

Mallar av typen `objectCarried` med `{person}` och `{object}` ("{time}, {room}: {person} bar på {object}.") används av generatorn för att visa vem som hade mordvapnet tidigare på kvällen (OPEN-QUESTIONS B34). Personen beskrivs alltid med signalement (`personAs: "trait"`). Saknas mallarna hoppar generatorn över de raderna.
