# Nákupní appka

Nákupní seznam ve stylu Listonicu (bez reklam) s porovnáním slevových akcí z **kupi.cz**.

## Funkce
- **Domů**: poslední seznamy s počtem koupených položek (např. `1/9`), tlačítko **＋ Nový seznam** s pojmenováním.
- **Seznam**: položky s kolečkem pro odškrtnutí a piktogramem kategorie (🥖 pečivo, 🥩 maso, 🍎 ovoce…), řazené podle kategorií. Koupené se přesunou dolů.
- **Akce**: ke každé položce se dohledají slevy a zobrazí se **loga obchodů v kolečku** (`public/logos/`, převzatá z kupi.cz). Obchody se porovnávají podle ceny za kg / l / ks, takže 6× 0,5 l a jedna lahev se srovnají férově. Nejlevnější obchod má ★, pod názvem je „od 25,90 Kč v Albert (−52 %)“. Klepnutím na loga se otevře přehled všech nabídek.
- **Nejvýhodnější obchod**: nad seznamem i na domovské stránce je vidět, kde máš nejvíc položek nejlevněji. Počítá se z celého seznamu včetně odškrtnutých položek, takže se doporučení během nákupu nemění.
- **Databáze ~430 položek** v 21 kategoriích (`public/products.json`) s kreslenými ikonami (`public/icons/`). Nové položky se automaticky zařadí do kategorie (např. „kuřecí řízek“ → maso) a **ukládají se do paměti**. Když kategorii změníš, aplikace si to zapamatuje. Nejčastěji kupované položky se nabízejí jako první.
- Úprava položky (množství, jednotka, poznámka, kategorie), přejmenování/duplikace/sdílení/mazání seznamu.
- **Mé obchody**: vybereš si obchody, kam chodíš (např. Kaufland, Billa, Lidl). Akce z ostatních obchodů se nikde neukazují.
  Po zadání obce nebo PSČ a okruhu (2–20 km) appka najde prodejny v okolí (OpenStreetMap: Nominatim + Overpass),
  ukáže vzdálenost k nejbližší pobočce a jedním tlačítkem nastaví sledování jen obchodů v okolí.
- PWA: jde přidat na plochu telefonu a funguje i offline (kromě načítání akcí).

## Spuštění
```bash
npm start            # http://localhost:3000, akce živě z kupi.cz
npm run demo         # vymyšlené akce, pro vývoj bez internetu
npm test
```
Je potřeba jen Node.js 18+, žádné další závislosti.

## Jak funguje hledání akcí
Prohlížeč se nemůže dotazovat kupi.cz napřímo (CORS), proto `server.js` dělá proxy na `/api/deals?q=…`.
`src/kupi.js` stáhne stránku vyhledávání a zkusí tři strategie parsování: JSON-LD → bloky podle CSS tříd → obecná heuristika „obchod + cena v Kč“.
Výsledky se cachují 6 hodin na serveru i v prohlížeči.

Seznamy a naučené položky jsou uložené v prohlížeči (localStorage).

## Ranní aktualizace cen
Server si pamatuje hledané položky (`data/queries.json`) a každé ráno v **6:00 pražského času** znovu stáhne jejich akce.
Aplikace v telefonu bere ceny staršího data než dnešních 6:00 jako zastaralé a načte nové. Hodina jde změnit přes `PRICE_REFRESH_HOUR`.
Položky, které nikdo 30 dní nehledal, se přestanou aktualizovat.

## Ovládání
- Potažením položky doprava ji označíš jako koupenou (zelený pruh s fajfkou), u koupené ji tím vrátíš zpět.
- Potažením doleva ji smažeš (v oznámení dole jde smazání vrátit).
