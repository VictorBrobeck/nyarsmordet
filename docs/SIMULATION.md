# Simulering av omgångar

Genererad av `npm run simulate` (4 fall × 3 genomspelningar per spelarantal och värld, tak 12 omgångar).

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

| Spelare | Spel | Median omgång löst | Rek. omgångar | Vinst vid 4 | Vinst vid 6 | Vinst vid rek. | Vinst vid 12 | Löst senast omg. 6 | 6 av 10 |
|---|---|---|---|---|---|---|---|---|---|
| 4 | 12 | 8 | 12 | 8 % | 42 % | 83 % | 83 % | 33 % | 15 % |
| 5 | 12 | 7 | 12 | 25 % | 50 % | 100 % | 100 % | 50 % | 30 % |
| 6 | 12 | 7 | 8 | 42 % | 50 % | 100 % | 100 % | 42 % | 45 % |
| 7 | 12 | 5 | 10 | 42 % | 75 % | 100 % | 100 % | 75 % | 53 % |
| 8 | 12 | 7 | 10 | 33 % | 50 % | 100 % | 100 % | 42 % | 50 % |
| 9 | 12 | 6 | 8 | 33 % | 75 % | 100 % | 100 % | 75 % | 70 % |
| 10 | 12 | 7 | 10 | 42 % | 50 % | 100 % | 100 % | 50 % | 63 % |
| 11 | 12 | 6 | 10 | 17 % | 75 % | 100 % | 100 % | 75 % | 70 % |
| 12 | 12 | 7 | 9 | 42 % | 58 % | 100 % | 100 % | 50 % | 57 % |
| 13 | 12 | 5 | 9 | 42 % | 75 % | 100 % | 100 % | 75 % | 57 % |
| 14 | 12 | 5 | 9 | 50 % | 83 % | 100 % | 100 % | 83 % | 60 % |
| 15 | 12 | 6 | 8 | 42 % | 83 % | 100 % | 100 % | 75 % | 60 % |
| 16 | 12 | 6 | 9 | 50 % | 75 % | 100 % | 100 % | 58 % | 52 % |

## Nyårsnatten på Ekholmens herrgård (`placeholder`)

| Spelare | Spel | Median omgång löst | Rek. omgångar | Vinst vid 4 | Vinst vid 6 | Vinst vid rek. | Vinst vid 12 | Löst senast omg. 6 | 6 av 10 |
|---|---|---|---|---|---|---|---|---|---|
| 4 | 12 | 8 | 12 | 42 % | 25 % | 100 % | 100 % | 25 % | 38 % |
| 5 | 12 | 6 | 9 | 25 % | 67 % | 100 % | 100 % | 67 % | 30 % |
| 6 | 12 | 6 | 7 | 17 % | 83 % | 100 % | 100 % | 75 % | 30 % |
| 7 | 12 | 6 | 12 | 42 % | 83 % | 100 % | 100 % | 67 % | 53 % |
| 8 | 12 | 8 | 10 | 33 % | 33 % | 100 % | 100 % | 33 % | 45 % |
| 9 | 12 | 5 | 7 | 25 % | 67 % | 100 % | 100 % | 67 % | 48 % |
| 10 | 12 | 6 | 11 | 42 % | 67 % | 100 % | 100 % | 58 % | 38 % |
| 11 | 12 | 6 | 10 | 42 % | 58 % | 100 % | 100 % | 58 % | 57 % |
| 12 | 12 | 6 | 9 | 58 % | 92 % | 100 % | 100 % | 67 % | 50 % |
| 13 | 12 | 7 | 9 | 25 % | 67 % | 100 % | 100 % | 50 % | 50 % |
| 14 | 12 | 6 | 9 | 25 % | 58 % | 100 % | 100 % | 58 % | 60 % |
| 15 | 12 | 5 | 9 | 58 % | 83 % | 100 % | 100 % | 75 % | 50 % |
| 16 | 12 | 5 | 11 | 58 % | 67 % | 100 % | 100 % | 58 % | 65 % |
