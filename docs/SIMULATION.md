# Simulering av omgångar

Genererad av `npm run simulate` (40 fall × 5 genomspelningar per spelarantal och värld, tak 12 omgångar).

## Rekommendation

**Standard maxRounds = 7.** Värden kan ändra det i lobbyn; sista omgången kräver dom.

- Simuleringen behöver upp till 12 omgångar för att gruppens vinstchans ska plana ut (95 % av bästa) i standardvärlden.
- Med cirka 5 minuter per omgång (lägg rad 1, diskutera 3, rösta 1) ryms 7 omgångar i målet på 35 minuter.
- Rekommendationen är det mindre av dessa två, men minst 4. Det gör inget om spelet drar över när spänningen är hög; nedräkningarna stannar på 0:00 och låser inget.

## Modell

- Varje omgång visar alla som inte sitter häktade en slumpad rad (ingen strategi).
- Gruppen använder lösaren på de synliga raderna. Är fallet löst försöker gruppen döma från omgång 2.
- Annars häktas gruppens främsta misstänkta (avslöjade lögnare, personer i mordrummet). Mördaren och medhjälparen röstar för att häkta ett nyckelvittne.
- Dom kräver mer än hälften av rösterna från de icke-häktade. Lika = ingen dom. Ärliga följer slutsatsen med 90 % (löst) eller 70 % (aning).
- Sista omgången kräver dom. Utan dom vinner mördaren.
- "6 av 10" är specens kontroll: andel slumpade utfall där fallet går att lösa när varje spelare bara visar 6 slumpade rader och 2 spelare sitter häktade.

Riktiga spelare väljer rader med avsikt, så siffrorna är en försiktig undre gräns för hur snabbt gruppen kan lösa fallet.

## Nyårsmordet på Villa Silvervik (`silvervik`)

| Spelare | Spel | Median omgång löst | Rek. omgångar | Vinst vid 4 | Vinst vid 6 | Vinst vid 7 (standard) | Vinst vid rek. | Vinst vid 12 | Löst senast omg. 6 | 6 av 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| 4 | 200 | 8 | 12 | 24 % | 42 % | 54 % | 93 % | 93 % | 35 % | 22 % |
| 5 | 200 | 7 | 11 | 30 % | 53 % | 68 % | 98 % | 100 % | 48 % | 33 % |
| 6 | 200 | 6 | 10 | 41 % | 68 % | 77 % | 98 % | 100 % | 63 % | 45 % |
| 7 | 200 | 5 | 9 | 41 % | 74 % | 82 % | 97 % | 100 % | 70 % | 49 % |
| 8 | 200 | 6 | 10 | 37 % | 67 % | 79 % | 98 % | 100 % | 63 % | 54 % |
| 9 | 200 | 5 | 10 | 40 % | 65 % | 83 % | 97 % | 100 % | 64 % | 51 % |
| 10 | 200 | 5 | 9 | 38 % | 71 % | 81 % | 96 % | 100 % | 67 % | 54 % |
| 11 | 200 | 6 | 9 | 40 % | 69 % | 80 % | 96 % | 100 % | 65 % | 62 % |
| 12 | 200 | 5 | 9 | 45 % | 74 % | 85 % | 98 % | 100 % | 71 % | 61 % |
| 13 | 200 | 5 | 9 | 45 % | 69 % | 83 % | 97 % | 100 % | 64 % | 58 % |
| 14 | 200 | 5 | 8 | 45 % | 77 % | 85 % | 95 % | 100 % | 73 % | 62 % |
| 15 | 200 | 5 | 9 | 42 % | 76 % | 88 % | 98 % | 100 % | 72 % | 68 % |
| 16 | 200 | 6 | 9 | 42 % | 69 % | 86 % | 98 % | 100 % | 66 % | 64 % |

## Nyårsnatten på Ekholmens herrgård (`placeholder`)

| Spelare | Spel | Median omgång löst | Rek. omgångar | Vinst vid 4 | Vinst vid 6 | Vinst vid 7 (standard) | Vinst vid rek. | Vinst vid 12 | Löst senast omg. 6 | 6 av 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| 4 | 200 | 8 | 12 | 27 % | 44 % | 49 % | 95 % | 95 % | 31 % | 23 % |
| 5 | 200 | 7 | 11 | 22 % | 49 % | 64 % | 97 % | 100 % | 44 % | 30 % |
| 6 | 200 | 6 | 10 | 41 % | 65 % | 75 % | 99 % | 100 % | 55 % | 46 % |
| 7 | 200 | 6 | 10 | 40 % | 69 % | 78 % | 99 % | 100 % | 65 % | 49 % |
| 8 | 200 | 6 | 11 | 32 % | 59 % | 70 % | 99 % | 100 % | 55 % | 50 % |
| 9 | 200 | 6 | 10 | 35 % | 62 % | 76 % | 97 % | 100 % | 57 % | 49 % |
| 10 | 200 | 6 | 10 | 33 % | 64 % | 78 % | 99 % | 100 % | 61 % | 52 % |
| 11 | 200 | 5 | 9 | 39 % | 74 % | 85 % | 99 % | 100 % | 72 % | 65 % |
| 12 | 200 | 5 | 9 | 42 % | 74 % | 86 % | 99 % | 100 % | 70 % | 59 % |
| 13 | 200 | 6 | 9 | 34 % | 69 % | 83 % | 96 % | 100 % | 68 % | 60 % |
| 14 | 200 | 5 | 9 | 55 % | 77 % | 89 % | 97 % | 100 % | 74 % | 65 % |
| 15 | 200 | 5 | 9 | 43 % | 77 % | 88 % | 99 % | 100 % | 75 % | 63 % |
| 16 | 200 | 5 | 8 | 53 % | 80 % | 90 % | 96 % | 100 % | 75 % | 66 % |
