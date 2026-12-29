# Simulering av omgångar

Genererad av `npm run simulate` (20 fall × 5 genomspelningar per spelarantal och värld, tak 12 omgångar).

## Rekommendation

**Standard maxRounds = 7.** Värden kan ändra det i lobbyn; sista omgången kräver dom.

- Simuleringen behöver upp till 12 omgångar för att gruppens vinstchans ska plana ut (95 % av bästa) i standardvärlden.
- Med cirka 5 minuter per omgång (lägg rad 1, diskutera 3, rösta 1) ryms 7 omgångar i målet på 35 minuter.
- Rekommendationen är det mindre av dessa två, men minst 4. Det gör inget om spelet drar över när spänningen är hög; nedräkningarna stannar på 0:00 och låser inget.

## Per svårighetsnivå (Silvervik)

| Nivå | Behövs för att plana ut | Förslag maxRounds | Vinst vid standard, 4 / 8 / 12 / 16 spelare |
|---|---|---|---|
| Medel | 12 | 7 | 44 % / 67 % / 72 % / 73 % |
| Lätt | 11 | 7 | 52 % / 72 % / 73 % / 80 % |

## Modell

- Varje omgång visar alla som inte sitter häktade en slumpad rad (ingen strategi).
- Gruppen använder lösaren på de synliga raderna. Är fallet löst försöker gruppen döma från omgång 2.
- Annars häktas gruppens främsta misstänkta (avslöjade lögnare, personer i mordrummet). Mördaren och medhjälparen röstar för att häkta ett nyckelvittne.
- Dom kräver mer än hälften av rösterna från de icke-häktade. Lika = ingen dom. Ärliga följer slutsatsen med 90 % (löst) eller 70 % (aning).
- Sista omgången kräver dom. Utan dom vinner mördaren.
- "6 av 10" är specens kontroll: andel slumpade utfall där fallet går att lösa när varje spelare bara visar 6 slumpade rader och 2 spelare sitter häktade.

Riktiga spelare väljer rader med avsikt, så siffrorna är en försiktig undre gräns för hur snabbt gruppen kan lösa fallet.

## Nyårsmordet på Villa Silvervik (`silvervik`), nivå Medel

| Spelare | Spel | Median omgång löst | Rek. omgångar | Vinst vid 4 | Vinst vid 6 | Vinst vid 7 (standard) | Vinst vid rek. | Vinst vid 12 | Löst senast omg. 6 | 6 av 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| 4 | 100 | 9 | 12 | 20 % | 39 % | 44 % | 93 % | 93 % | 26 % | 22 % |
| 5 | 100 | 7 | 10 | 26 % | 50 % | 66 % | 97 % | 100 % | 46 % | 34 % |
| 6 | 100 | 7 | 11 | 28 % | 55 % | 71 % | 99 % | 100 % | 46 % | 34 % |
| 7 | 100 | 7 | 10 | 31 % | 55 % | 68 % | 95 % | 100 % | 50 % | 36 % |
| 8 | 100 | 7 | 10 | 35 % | 51 % | 67 % | 96 % | 100 % | 41 % | 34 % |
| 9 | 100 | 7 | 10 | 23 % | 50 % | 67 % | 99 % | 100 % | 44 % | 28 % |
| 10 | 100 | 7 | 10 | 31 % | 52 % | 66 % | 99 % | 100 % | 43 % | 34 % |
| 11 | 100 | 6 | 10 | 25 % | 54 % | 71 % | 98 % | 100 % | 52 % | 36 % |
| 12 | 100 | 7 | 9 | 24 % | 52 % | 72 % | 96 % | 100 % | 49 % | 41 % |
| 13 | 100 | 7 | 10 | 19 % | 46 % | 70 % | 100 % | 100 % | 41 % | 44 % |
| 14 | 100 | 7 | 10 | 24 % | 56 % | 73 % | 99 % | 100 % | 48 % | 39 % |
| 15 | 100 | 6 | 10 | 34 % | 60 % | 76 % | 100 % | 100 % | 52 % | 40 % |
| 16 | 100 | 7 | 10 | 28 % | 58 % | 73 % | 98 % | 100 % | 50 % | 41 % |

## Nyårsmordet på Villa Silvervik (`silvervik`), nivå Lätt

| Spelare | Spel | Median omgång löst | Rek. omgångar | Vinst vid 4 | Vinst vid 6 | Vinst vid 7 (standard) | Vinst vid rek. | Vinst vid 12 | Löst senast omg. 6 | 6 av 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| 4 | 100 | 8 | 11 | 25 % | 38 % | 52 % | 94 % | 97 % | 32 % | 19 % |
| 5 | 100 | 8 | 10 | 20 % | 39 % | 52 % | 96 % | 100 % | 38 % | 32 % |
| 6 | 100 | 7 | 11 | 34 % | 52 % | 63 % | 96 % | 100 % | 45 % | 34 % |
| 7 | 100 | 7 | 10 | 20 % | 53 % | 65 % | 99 % | 100 % | 49 % | 34 % |
| 8 | 100 | 6 | 9 | 33 % | 64 % | 72 % | 96 % | 100 % | 56 % | 34 % |
| 9 | 100 | 6 | 10 | 28 % | 57 % | 71 % | 98 % | 100 % | 54 % | 41 % |
| 10 | 100 | 6 | 9 | 29 % | 58 % | 76 % | 96 % | 100 % | 54 % | 50 % |
| 11 | 100 | 6 | 10 | 33 % | 63 % | 70 % | 99 % | 100 % | 61 % | 49 % |
| 12 | 100 | 6 | 10 | 32 % | 61 % | 73 % | 100 % | 100 % | 57 % | 50 % |
| 13 | 100 | 6 | 9 | 35 % | 63 % | 75 % | 95 % | 100 % | 59 % | 51 % |
| 14 | 100 | 6 | 9 | 32 % | 64 % | 81 % | 98 % | 100 % | 60 % | 52 % |
| 15 | 100 | 6 | 10 | 35 % | 65 % | 76 % | 99 % | 100 % | 59 % | 46 % |
| 16 | 100 | 6 | 9 | 32 % | 63 % | 80 % | 97 % | 100 % | 57 % | 38 % |

## Nyårsnatten på Ekholmens herrgård (`placeholder`), nivå Medel

| Spelare | Spel | Median omgång löst | Rek. omgångar | Vinst vid 4 | Vinst vid 6 | Vinst vid 7 (standard) | Vinst vid rek. | Vinst vid 12 | Löst senast omg. 6 | 6 av 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| 4 | 100 | 8 | 12 | 25 % | 40 % | 49 % | 93 % | 93 % | 32 % | 21 % |
| 5 | 100 | 7 | 12 | 16 % | 45 % | 58 % | 99 % | 99 % | 40 % | 34 % |
| 6 | 100 | 7 | 10 | 33 % | 55 % | 71 % | 97 % | 100 % | 44 % | 38 % |
| 7 | 100 | 7 | 10 | 29 % | 54 % | 63 % | 95 % | 100 % | 47 % | 38 % |
| 8 | 100 | 7 | 10 | 32 % | 55 % | 70 % | 95 % | 100 % | 44 % | 37 % |
| 9 | 100 | 7 | 9 | 27 % | 52 % | 67 % | 95 % | 100 % | 50 % | 44 % |
| 10 | 100 | 6 | 10 | 30 % | 64 % | 80 % | 99 % | 100 % | 59 % | 36 % |
| 11 | 100 | 6 | 10 | 29 % | 59 % | 67 % | 99 % | 100 % | 52 % | 43 % |
| 12 | 100 | 6 | 10 | 28 % | 63 % | 72 % | 100 % | 100 % | 56 % | 43 % |
| 13 | 100 | 6 | 10 | 29 % | 64 % | 75 % | 99 % | 100 % | 55 % | 43 % |
| 14 | 100 | 6 | 9 | 26 % | 57 % | 79 % | 98 % | 100 % | 53 % | 49 % |
| 15 | 100 | 6 | 9 | 32 % | 56 % | 70 % | 95 % | 100 % | 51 % | 42 % |
| 16 | 100 | 7 | 10 | 33 % | 60 % | 70 % | 99 % | 100 % | 48 % | 49 % |
