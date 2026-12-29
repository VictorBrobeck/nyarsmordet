# Nyårsmordet – stilguide

Humoristisk 1930-talscartoon för mobilwebbappen. Gummiarmsfigurer, art déco och Agatha Christie-epokens nyårsfest: frack, pärlor, höga hattar. Bara den allmänna epokstilen, inga skyddade figurer.

Underlag: spelspecifikation v4, Brobecks UX-testchecklista och Victors fotoprops. Version 5, 29 december 2026. Slutlig lista: 16 karaktärskännetecken, ett per spelare. Bygget ska vara spelbart 31 december 2026 på kvällen, så allt går att göra med CSS-variabler, två Google Fonts och lätta PNG-klistermärken.

Tokens som Hack kan klistra in: `/workspace/nyarsmordet-design/tokens.css`.
Klistermärken som gäller: transparenta PNG, `/workspace/nyarsmordet-design/stickers-png/<id>.png` (512×512).
Prov: `/workspace/nyarsmordet-design/stickers-png-prov.png`.
SVG-reserv, gäller inte: `/workspace/nyarsmordet-design/stickers/<id>.svg`.

## 1. Riktning

Nyårsfest i ett hus, tecknad som tidig 1930-talsanimation: tjock tuschkontur, runda gummiarmar, vita handskar, pajögon och platta färger. Art déco ger tunna geometriska linjer, trappstegshörn och solfjädersformer. Det är epokens egen solfjäder, inte 1950-talets stjärnburst, och inget atomic age, inga halvtonsprickor som seriestil och inga rymdformer.

Humorn sitter i klistermärkena och i formuleringarna. Gränssnittet ska vara lugnt, eftersom 4–16 personer läser ett pussel medan de pratar.

**Kvällsläge.** Spelet spelas på nyårsafton, ofta i dämpat ljus. En ljus skärm bländar och lyser upp ansiktet. Varmt nästan svart botten med elfenbensfärgad text ger hög läsbarhet utan att mobilen blir en lampa. 1930-talskänslan kommer från antikguld, vinrött, plommon och elfenben mot den mörka botten, plus kontur och déco-linjer. Ett ljust läge behövs inte till premiären.

## 2. Färgpalett

En enda accentfärg betyder klickbart: antikguld `#E2B75A`. Den används på primärknappar, länkar, valt läge och fokus. Den används inte som dekor på rubriker, ramar eller ikoner. Déco-linjer får vara den dämpade mässingen `#8C7344`, som inte är knappfärg. Vinrött, plommon, smaragd och brunt hör till illustration och klistermärken.

| Roll | Namn | Hex | Kontrast |
|---|---|---|---|
| Bakgrund | Kväll | `#100E0C` | – |
| Kort och ark | Salong | `#1B1814` | – |
| Zebra, tonad knapp, fält | Upphöjd | `#28231E` | – |
| Brödtext och rubrik | Elfenben | `#F4EBD6` | 16,24:1 mot bakgrund, 14,91:1 mot kort, 13,12:1 mot upphöjd |
| Sekundär text | Dämpad | `#D2C4A8` | 11,19:1 mot bakgrund, 10,28:1 mot kort, 9,04:1 mot upphöjd |
| Häktads rader | Ask | `#B0A48E` | 7,84:1 mot bakgrund. Alltid tillsammans med ordet Häktad |
| Accent, bara klickbart | Antikguld | `#E2B75A` | 10,23:1 mot bakgrund, 9,39:1 mot kort |
| Text på accent | Bläck | `#1A1408` | 9,72:1 mot antikguld |
| Fel, bara status | Ljus korall | `#F0B0A4` | status som text, inte knapp |
| Klart, bara status | Ljus salvia | `#B7D7C4` | status som text plus prick |
| Illustration | Vinrött | `#7A2433` | dekor |
| Illustration | Rött | `#C4333A` | läppar, djävulsglasögon |
| Illustration | Plommon | `#8C3040` | fjädermask |
| Illustration | Smaragd | `#1F4D40` | dekor |
| Illustration | Brunt | `#3A2A22` | hatt, pipa, cigarr |
| Klistermärkeskant | Elfenben | `#F4EBD6` | urklippt kant |
| Déco-linje | Mässing | `#8C7344` | dekor, aldrig klickbar |

Alla textpar klarar WCAG AA, och brödtext ligger över 4,5:1. Kontrasten är räknad med WCAG:s relativa luminans.

**Gråskaletest.** I svartvitt är guldknappen den ljusaste stora ytan och texten på den är mörk, så primärhandlingen syns genom ljushet och storlek. Valt läge är samma ljusa fyllnad. Häktade rader skiljs med ordet Häktad och lägre ljushet, inte med en kulör.

## 3. Typsnitt

| Roll | Typsnitt | Vikt | Storlek |
|---|---|---|---|
| Titel och rubrik | Limelight | 400 | titel 40 px, rubrik 28 px |
| Brödtext, knappar, listor | Source Sans 3 | 400, 600, 700 | 17 px bröd, 15 px sekundärt, knapp 18 px / 700 |

```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Limelight&family=Source+Sans+3:wght@400;600;700&display=swap" rel="stylesheet">
```

**Svenska tecken.** Fontfilerna hämtades från Google Fonts och cmap kontrollerades med fontTools. Både Limelight och Source Sans 3 innehåller å, ä, ö, Å, Ä och Ö. Limelight är en art déco-display och används bara för titlar och korta rubriker. Den har en vikt, så fetstil ska inte simuleras. Brödtext, iakttagelser och knappar sätts i Source Sans 3. Ingen text under 15 px. Rubriker är elfenbensfärgade, aldrig guldfärgade.

Prov: `typsnittsprov.png`.

## 4. Illustration och klistermärken

- Tjock kontur i tusch `#1A140F`.
- Skuggade, detaljerade cartoonillustrationer i 1930-talsstil, med blanka högdagrar och fjädrar med textur, som på `klistermarkesark.jpg`. Inte de platta SVG-formerna.
- Art déco-ramar och solfjädrar bara runt titeln och vid avslöjandet, i mässing `#8C7344`, aldrig bakom löptext.
- Gummiarmsfigurer får synas i lobbyn och vid avslöjandet: runda lemmar, vita handskar, pajögon, frack eller pärlor. Egna figurer, inte Musse Pigg, Betty Boop eller Cuphead.
- Varje klistermärke har en gräddvit utstansad kant. Mörka märken (hatt, mustasch, pipa) syns mot `#100E0C` tack vare den ljusa kanten.
- Selfien är spelarens eget foto. Märkena är de transparenta PNG-filerna ovanpå och dras, skalas och roteras med fingret. Ingen ansiktsspårning.

Klistermärkena motsvarar Victors fysiska fotoprops, ritade i 30-talsstil. Form och färg följer fotona, men i den gemensamma paletten.

**Karaktärskännetecken, exakt 16.** Ett per spelare. Alla 16 är karaktärskännetecken, inklusive filmklappa, skylten Not drunk! och skylten Drama Queen. Utöver dem finns fem extra-klistermärken, som inte är kännetecken.

De tidigare bortvalda prylarna är nu extra-klistermärken: valfria för alla spelare, inte kännetecken. De ligger i `stickers-png/extra/` och id börjar på `extra-`. Se tabellen nedan.

Varje märke har en egen signaturfärg, så att de går att skilja åt även vid cirka 32 px och på tidslinjen. Färgen räcker inte ensam: varje märke har också en egen siluett. Hatt, mustasch, pipa och den mörkröda glansläppen har ljus kontur så att de syns mot bakgrunden.

De tre läpparna:
- `lappar-tander`: stort gummiarmsflin, varm rosa/magenta #E878B0. Den stora vita tandraden är siluetten som syns först.
- `lappar-glans`: glansiga, lite tänder, mörkröd mot oxblod #8E1B2C, med ljus glansreflex och ljus kontur. Formen är öppen.
- `lappar-rod`: stängd mun, klart signalröd #E0242F. Formen är stängd och plattare.

De två röda skiljer sig i ljushet och i form: den öppna glansläppen är mörkare och visar lite tänder, den stängda munnen är ljusare och rödare. Prov: `stickers-png-prov.png`.

Storlek anges som andel av selfiens bredd. Ankarpunkt är var märkets mitt hamnar när det läggs på. Spelaren kan sedan flytta, skala och rotera.

| Id | Svenska | Engelska | Kategori | Ankare och standardstorlek | Signaturfärg | Roll |
|---|---|---|---|---|---|---|
| `hog-hatt` | Svart hög hatt | Black top hat | huvud | Hjässans mitt, strax ovanför hårfästet. Bredd 62 % | #F4EBD6 | Kännetecken |
| `mustasch` | Mustasch | Moustache | mun | Mellan näsa och överläpp. Bredd 38 % | #E4D2AE | Kännetecken |
| `glasogon-bryn-mustasch` | Glasögon med ögonbryn och mustasch | Glasses with eyebrows and moustache | ögon | Mellan ögonen. Bredd 68 %. Mustaschen hänger under glasen | #E2B75A | Kännetecken |
| `djavulsglasogon` | Djävulsglasögon med fjädrar | Devil glasses with feathers | ögon | Mellan ögonen. Bredd 70 % | #F06A3A | Kännetecken |
| `partyglasogon-randiga` | Randiga partyglasögon | Striped party glasses | ögon | Mellan ögonen. Bredd 64 % | #F6E7A8 | Kännetecken |
| `partyhatt-fjader` | Partyhatt med fjäder | Party hat with feather | huvud | Hjässans mitt, strax ovanför hårfästet. Bredd 48 % | #D4922A | Kännetecken |
| `fjadermask` | Fjädermask | Feather mask | ögon | Mellan ögonen. Bredd 66 % | #C45C9A | Kännetecken |
| `prickig-fluga` | Prickig fluga | Polka-dot bow tie | accessoar | Under hakan, vid halsen. Bredd 36 % | #D46A7A | Kännetecken |
| `cigarr` | Cigarr | Cigar | mun | Mungipan, pekar utåt. Bredd 42 % | #A86B3C | Kännetecken |
| `pipa` | Pipa | Pipe | mun | Mungipan, skaftet utåt. Bredd 40 % | #8FA4B8 | Kännetecken |
| `lappar-tander` | Stora leende läppar med tänder | Big smiling lips with teeth | mun | Munnen. Bredd 42 % | #E878B0 | Kännetecken |
| `lappar-glans` | Glansiga läppar med lite tänder | Glossy lips with a few teeth | mun | Munnen. Bredd 34 % | #8E1B2C | Kännetecken |
| `lappar-rod` | Röda läppar | Red lips | mun | Munnen. Bredd 32 % | #E0242F | Kännetecken |
| `filmklappa` | Filmklappa | Clapperboard | skylt | Nedre hörnet. Bredd 40 % | #6EA0D6 | Kännetecken |
| `skylt-not-drunk` | Not drunk! | Not drunk! | skylt | Nedre kanten, vid sidan av ansiktet. Bredd 52 % | #3EAE9A | Kännetecken |
| `skylt-drama-queen` | Drama Queen | Drama Queen | skylt | Nedre kanten, vid sidan av ansiktet. Bredd 52 % | #B7C98A | Kännetecken |

Filerna som gäller heter `stickers-png/<id>.png`: transparenta PNG, 512×512, märket centrerat med lite marginal och den gräddvita utstansade kanten kvar. De är genererade i samma stil som `klistermarkesark.jpg`. SVG-filerna i `stickers/<id>.svg` finns kvar som reserv och gäller inte. Mustaschen är svart som på stilarket och syns mot mörkt hår och mot bakgrunden genom den ljusa kanten. Signaturfärgen `#E4D2AE` är kvar som skiljefärg i tabellen.

Om rollens kännetecken är en doft eller en röst visas det som text på rollkortet och tvingas inte in som märke. Det kännetecken som hör till rollen ska vara förvalt eller markerat i märkesraden, så spelaren hittar rätt pryl utan att leta.

**Extra-klistermärken.** Valfria för alla spelare. De är inte någons kännetecken och ersätter inte de 16. Samma teknik som kännetecknen: transparent PNG, 512×512, gräddvit utstansad kant, skuggad 1930-talscartoon.

I märkesraden visas de 16 kännetecknen först, i tabellens ordning. Extrana visas efter dem. Rollens eget kännetecken ligger först bland kännetecknen.

Fotona har fyra läppar. Tre motsvaras av kännetecknen: det stora leendet blev det rosa flinet `lappar-tander`, de mörka glansiga läpparna med tänder blev `lappar-glans`, och de blanka stängda röda läpparna på första fotot blev `lappar-rod`. Två läppvarianter är extra: det stora röda leendet med tunga, här i guldorange så att det inte förväxlas med de röda eller rosa läpparna, och den plattare stängda röda munnen på andra fotot, här i violett så att den inte förväxlas med `lappar-rod`.

| Id | Svenska | Engelska | Kategori | Ankare och standardstorlek | Signaturfärg | Roll |
|---|---|---|---|---|---|---|
| `extra-hog-hatt-hny` | Hög hatt med Happy New Year | Top hat with Happy New Year | huvud | Hjässans mitt, strax ovanför hårfästet. Bredd 62 % | regnbågsband, #E0B040 | Extra |
| `extra-partyglasogon-hny` | Runda Happy New Year-festglasögon | Round Happy New Year party glasses | ögon | Mellan ögonen. Bredd 62 %. Texten sitter ovanför glasen | #8E2430 | Extra |
| `extra-skylt-happy-new-year` | Happy New Year-pil | Happy New Year arrow | skylt | Nedre kanten, vid sidan av ansiktet. Bredd 52 %. Pilen pekar åt höger | #1E3A6E | Extra |
| `extra-lappar-tunga` | Stort leende med tunga | Big smile with tongue | mun | Munnen. Bredd 44 % | #E39A2B | Extra |
| `extra-lappar-lila` | Violetta stängda läppar | Violet closed lips | mun | Munnen. Bredd 34 % | #6C3FA0 | Extra |

Filerna: `stickers-png/extra/<id>.png`. Prov: `stickers-extra-prov.png`.

## 5. Knappar, kort och komponenter

- **En primärhandling per vy**, guldfylld, minst 52 px hög, samma plats längst ner, nåbar utan scroll. Text i bläck `#1A1408`.
- **Sekundär knapp** är tonad `#28231E`, utan ram, elfenbenstext, minst 44 px.
- **Kort** har ytan `#1B1814`, radie 8 px, ingen ram. Inga kort i kort. Zebra med `#28231E` i stället för avdelare.
- **Val** är minst 44 px. Valt = guldfyllnad och bläcktext. Ingen bock som dyker upp och tar plats. Storlek och position ändras inte.
- **Status** är text med en prick, till exempel Ansluten eller Häktad. Den ser inte ut som en knapp.
- **Spelkoden** visas stort och går att läsa högt. Den är till för spelarna. Spelar-id, rollnycklar och generatorns namn syns inte.
- **Tryckytor** minst 44 × 44 px.
- **Marginal** 16 px, avstånd 12 px.
- Svenska och engelska blandas inte i samma vy, utom språkvalet Svenska / English.

## 6. Rörelse

Sparsam. Övergångar 120–200 ms, standard 160 ms. Ett klistermärke får en kort liten studs när det släpps. Avslöjandet får en déco-solfjäder som tonas in en gång. Ingen loopande animation. Vid `prefers-reduced-motion` stängs rörelsen av.

## 7. Ton i UI-texter

Humoristisk men tydlig. Skämtet får stå i en rubrik eller en tomtext, aldrig i stället för vad knappen gör. Knappen säger handlingen.

| Läge | Svenska | Engelska |
|---|---|---|
| Titel | Nyårsmordet | The New Year Murder |
| Spelare går med | Gå med | Join |
| Värden startar | Starta spelet | Start the game |
| Väntan | Vänta på värden. Mördaren har inte bråttom. | Wait for the host. The murderer is in no hurry. |
| Roll | Din hemliga roll | Your secret role |
| Selfie klar | Klar med selfien | Done with the selfie |
| Tidslinje | Lägg på tidslinjen | Add to the timeline |
| Tom tidslinje | Inga iakttagelser än. Lägg den första. | No observations yet. Add the first one. |
| Röstning | Rösta | Vote |
| Efter röst | Din röst är inne. Ingen ser vem du röstade på. | Your vote is in. Nobody sees who you voted for. |
| Häktad rad | Häktad | Detained |
| Avslöjande | Fallet är avslöjat | The case is revealed |

Fel i klarspråk: ”Koden stämmer inte. Kolla tecknen och försök igen.”

Mördarens falska iakttagelser ser exakt ut som alla andras på den gemensamma tidslinjen. Mördarens häktningskort har samma form, längd och stil som en oskyldigs tvingade kort.

## 8. Skärmarna

Tryck räknas från skärmens startläge. Ett fält som måste fyllas i räknas som ett. Målet är högst 3.

### 8.1 Lobby och anslutning

**Syfte:** spelaren kommer in med kod, namn och språk, och värden ser vilka som är med och startar.

- Titel i Limelight med en déco-solfjäder bakom, sedan språkvalet. Förval är telefonens språk om det är svenska eller engelska, annars svenska.
- Spelaren: kod, namn, **Gå med**. Om länken redan innehåller koden är fältet ifyllt.
- Värden: stor spelkod, lista över anslutna med det namn de skrev, **Starta spelet** längst ner. Roller visas inte i lobbyn.
- Tom lista: ”Ingen har anslutit än. Läs upp koden.”

| Uppgift | Startläge | Tryck |
|---|---|---|
| Gå med, kod från länk | Anslutningsskärmen | 2: namn + Gå med. Språkbyte +1 om det behövs |
| Gå med, kod uppläst | Anslutningsskärmen | 3: kod + namn + Gå med |
| Värden startar | Lobby med kod | 1: Starta spelet |
| Byta språk | Skärm med språkval | 1 |

### 8.2 Roll och karaktärsselfie

**Syfte:** spelaren läser sin hemliga roll och gör en selfie med rollens fysiska kännetecken som klistermärke.

- Rollkortet först: namn, motiv, kännetecken, hemlighet. **Min roll** finns kvar senare i spelet.
- Selfie: foto, sedan märkesraden. Rollens kännetecken ligger först och är markerat med ordet Ditt kännetecken, inte bara med färg. Tryck på ett märke lägger det på ankarpunkten, dra flyttar det.
- Filmklappan och skyltarna Not drunk! och Drama Queen ligger i samma märkesrad som de andra kännetecknen.
- **Klar med selfien** längst ner. Går att hoppa över selfien med en tonad knapp om kameran krånglar.
- Värden ser bara att alla är klara, inte någons roll.

| Uppgift | Startläge | Tryck |
|---|---|---|
| Läsa rollen | Rollskärmen | 0 |
| Lägga rollens kännetecken | Selfien tagen | 1, sedan dra |
| Bli klar med selfie och kännetecken | Rollskärmen | 3: ta selfie, välj märke, Klar |
| Öppna rollen igen senare | Tidslinjen | 1: Min roll |

### 8.3 Gemensam tidslinje

**Syfte:** spelaren lägger en iakttagelse och läser allas rader på sitt språk.

- Varje rad: tid, rum, text, avsändarens namn och lilla selfie, så ett kännetecken går att koppla till en person.
- Vald iakttagelse fylls med antikguld.
- **Lägg på tidslinjen** längst ner. Går att ångra tills omgången går vidare, så ingen ”Är du säker?”.
- Häktads rader grånar och får ordet Häktad.
- **Min roll** alltid synlig.

| Uppgift | Startläge | Tryck |
|---|---|---|
| Lägga en iakttagelse | Tidslinjen, listan synlig | 2: välj rad, Lägg på tidslinjen |
| Lägga en iakttagelse om listan är ett ark | Tidslinjen | 3: Mina iakttagelser, välj rad, Lägg |
| Läsa sin roll | Tidslinjen | 1 |
| Ångra senast lagda rad | Tidslinjen | 1: Ångra |

### 8.4 Häktning och domröstning

**Syfte:** anonym röst. I omgång 1 bara häktning. Från omgång 2: häkta någon annan, behålla den häktade, eller döma.

- Personerna som lika stora rader med selfie och namn. Vald person fylls med antikguld.
- Från omgång 2 ligger tre lika stora val överst: Häkta någon annan, Behåll, Döm.
- **Rösta** längst ner. Rösten går att ändra tills röstningen stängs.
- Efteråt: ”Din röst är inne” och hur många som röstat, aldrig vem som röstade vad.
- Den häktade ser frågan och sitt tvingade kort i samma kortstil som alla andra tvingade kort.

| Uppgift | Startläge | Tryck |
|---|---|---|
| Rösta på häktning | Röstningsskärmen | 2: välj person, Rösta |
| Välja att behålla | Röstning från omgång 2 | 2: Behåll, Rösta |
| Döma någon | Röstning från omgång 2 | 3: Döm, välj person, Rösta |
| Ändra sin röst innan stängning | Efter att ha röstat | 2: välj annan, Rösta |

### 8.5 Avslöjande

**Syfte:** alla ser vem som vann och offrets tidslinje.

- Först utfallet i en mening, sedan vem som var mördaren och medhjälparen om det fanns en.
- Därefter offrets tidslinje, på läsarens språk. Mordögonblicket markeras med ordet Mordet, inte bara med färg.
- Värdens **Spela igen** kan ligga längst ner som tonad knapp.

| Uppgift | Startläge | Tryck |
|---|---|---|
| Se vem som vann | Avslöjandet | 0 |
| Se offrets tidslinje | Avslöjandet | 0, scroll om den ligger under |
| Spela igen, värd | Avslöjandet | 1 |

## 9. Genomgång mot checklistan

| Punkt | Hur förslaget klarar den |
|---|---|
| Tryck | Nyckeluppgifterna ligger på 0–3 tryck. Inga bekräftelser för sådant som går att ändra. |
| Dolda objekt | Roll, språk, kännetecken och primärknapp syns. |
| Interna id | Bara spelkoden, som spelarna behöver. Klistermärkes-id är för bygget och visas inte i UI. |
| Enkelt | En accent, en primärknapp, inga kortramar, status som text. |
| Stabil layout | Valt läge är fyllnad. |
| Kontrast och gråskala | Se paletten. |
| Tryckytor | Minst 44 px, primärknapp 52 px. |

## 10. Bilder

- `klistermarkesark.jpg`: stilreferens som Victor tycker är snygg. Arket visar också Happy New Year-pilen, som nu finns som extra `extra-skylt-happy-new-year`.
- `stickers-png-prov.png`: de 16 PNG-klistermärken som gäller, i stort format och i 32 px på `#100E0C`.
- `stickers-png/<id>.png`: de 16 transparenta PNG-filerna.
- `stickers-extra-prov.png`: de fem extra-klistermärkena, med de 16 kännetecknen som jämförelse, i stort format och i 32 px på `#100E0C`.
- `stickers-png/extra/<id>.png`: de fem extra-klistermärkena.
- `stickers-svg-prov.png` och `stickers/`: SVG-reserven, som inte gäller.
- `lobby-mockup.jpg`: stämningsbild av lobbyn i 1930-talsstil. Avvikelser mot guiden: guldet används dekorativt på ramar, det finns bockar vid spelarna, och namnen ser ut som rollnamn. I lobbyn visas det namn spelaren skrev. Bockar ska inte läggas till, eftersom valt läge är fyllnad.
- `typsnittsprov.png`: Limelight och Source Sans 3 med åäö.
