# CLAUDE.md – Smart-city-aplikacija

Prototip koji za izabranu mernu stanicu preuzima merenja sa DunavNET platforme ekoNET/enviroNET
i odgovara na pitanje: „Da li je sada dobro vreme za šetnju ili trening napolju?“

Dve verzije istog scenarija, sa ISTIM izvorom podataka i ISTOM logikom preporuke:
- **Verzija A:** MCP App, interfejs u HTML/TypeScript (`src/ui-a/`)
- **Verzija B:** interfejs se crta pomoću A2UI – u našem chatu **izvorno** (AI sastavlja ekran, bez iframe-a), a za druge MCP hostove (npr. Claude Desktop) kao MCP App sa A2UI (`src/ui-b/`)

Specifikacija: https://claude.ai/artifact/1QxTUCGoYPhrSPBfhNPu3L
Podela rada i git pravila: `docs/PODELA-RADA.md`
Tim: Sara Živanović, Luka. Mentor: Srđan Krčo.

## Komande

```bash
npm install          # zavisnosti
npm start            # samo MCP server na http://localhost:3001/mcp (ekrani iz dist/, prvo npm run build)
npm run build        # typecheck + build ekrana A i B (dist/ui-a, dist/ui-b) i chat aplikacije (dist/chat, dist/chat-sandbox)
npm run chat         # chat aplikacija na http://localhost:3010 (treba i npm start; Groq ključ iz .env)
npm run demo         # sve za demo jednom komandom: build + MCP server (3001) + chat (3010)
npm run baza:provera # provera veze sa PostgreSQL bazom (DATABASE_URL iz .env)
npm run baza:uvoz    # uvoz vremena i vazduha (Open-Meteo, Sensor.Community) u bazu; prvo db/03-vazduh-vreme.sql
npm test             # testovi (node --test + tsx), fajlovi *.test.ts
npm run dev          # watch build ekrana + server (razvoj)
npm run typecheck    # tsc bez emitovanja
```

Ako neka od ovih skripti još ne postoji u `package.json`, reci to i predloži da se doda; ne preskači proveru ćutke.

Chat aplikacija (demo): `npm run demo` → http://localhost:3010 (ili `npm start` i `npm run chat` u dva terminala).
Stranica je kontrolna tabla; chat se otvara okruglom ikonicom dole desno. Prekidač u zaglavlju chata bira
„Verzija A · MCP App“ (naš chat, ekran u iframe-u) ili „Verzija B · A2UI“ (CopilotKit chat, AI slaže A2UI ekran);
`?verzija=B` odmah bira B. `?chat=1` odmah otvara chat,
`?mcp=http://localhost:3002/mcp` bira drugi MCP server (npr. drugi scenario).

Test host za razvoj (u drugom terminalu, iz kloniranog ext-apps repoa, van ovog projekta):
`cd ext-apps/examples/basic-host && npm start` → http://localhost:8080

Razvojno okruženje je Windows + PowerShell. Komande koje predlažeš moraju da rade u PowerShell-u.

## Arhitektura

| Komponenta | Folder | Vlasnik | Odgovornost |
|---|---|---|---|
| Zajednički tipovi | `src/core/tipovi.ts` | zajedno | `Rezultat` i ostali tipovi koje dele sve komponente |
| K1 ekoNET klijent | `src/core/ekonet/` | Sara | Poziva API, vraća normalizovane podatke (stanica, veličina, vrednost, jedinica, vreme) |
| K2 Modul pravila | `src/core/pravila/` | Luka | EAQI kategorija i provera svežine. Deterministički, bez LLM-a |
| K3 LLM korak | `src/core/llm/` | Luka | Iz rezultata K2 pravi kratak savet na srpskom i osnov saveta |
| K4 MCP server | `src/server/` | Sara | Registruje alate i `ui://` resurse, koristi K1–K3 |
| A2UI poruke | `src/server/a2ui.ts` | Luka | Pretvara `Rezultat` u A2UI poruke za verziju B |
| AI raspored (verzija B) | `src/server/a2ui-raspored.ts`, `a2ui-ai.ts` | Luka | Na želju korisnika (`prikaz`) LLM bira raspored iz kataloga; server ga proverava i prevodi u A2UI. Vrednosti samo preko `path`, bez cifara u tekstu; za stale/no_data/error uvek fiksni ekran |
| Prikaz A | `src/ui-a/` | Sara | `ui://` HTML/TS ekran |
| Prikaz B (MCP App) | `src/ui-b/` | Luka | A2UI renderer unutar MCP App-a – za hostove koji ne znaju A2UI |
| A2UI renderer katalog | `src/a2ui/` | Luka | Naš katalog za renderer (osnovni v0.9 + `KategorijaBadge`, `Grafikon24h`); koriste ga `src/ui-b/` i chat. Chat koristi prošireni `katalog-chat.ts` (+ `GrafikonNiz`, `PrognozaSati`, `MapaSenzora`) za vreme, vodu i mapu |
| A2UI podaci iz baze | `src/server/dashboard-a2ui.ts` | Luka | `get_dashboard` vraća i `a2ui.podaci` (gotov data model: vazduh bez saveta, `/meteo/…`, `/voda/…`, `/senzori`); u verziji B AI sam slaže izgled prema pitanju, putanje su u `src/zajednicko/a2ui-katalog.ts` |
| Zajedničko za prikaze | `src/zajednicko/` | zajedno | EAQI boje (`boje-eaqi.ts`), ID A2UI kataloga i imena komponenti (`a2ui-katalog.ts`), format vrednosti i „pre X min“ (`format.ts`), geometrija i boje grafikona (`geometrija.ts`) |
| Chat aplikacija (naš MCP host) | `src/chat/` | Luka | Chat sa Groq-om (`server.ts`, port 3010), stranica sa prekidačem A/B (`ui/`), sandbox za ekrane verzije A (`sandbox/`, port 3011). Verzija B: AI sastavlja A2UI ekran (`a2ui-agent.ts`, zvanični SDK `@a2ui/agent` + naše provere), chat ga crta izvorno (`ui/a2ui-prikaz.ts`). Ne računa ništa: podatke uzima iz MCP alata |
| Verzija B preko CopilotKit-a | `src/chat/copilotkit.ts`, `copilotkit-ekran.ts`, `src/chat/ui/copilot/` | Luka | CopilotKit runtime (`/api/copilotkit`, Groq + naš MCP server), agent `a2ui`: AI poziva MCP alate pa slaže raspored preko našeg alata `prikazi_ekran`; server dodaje podatke i proverava raspored (ugrađeni A2UI alat je isključen jer bi AI upisivao brojeve). React deo (katalog `katalog.tsx`) se učitava tek kad se izabere B. Zahtev ka Groq-u se skraćuje (`prilagodiZahtev`) zbog limita 8000 tokena/min |
| Prijava (Microsoft Entra) | `src/auth/`, `src/core/baza/korisnici-tipovi.ts` | Luka | Samo Entra ID jedne organizacije (bez lokalnih naloga): `/auth/entra/prijava` → `/auth/entra/povratak`, sesija u httpOnly kolačiću (u bazi samo heš tokena), `/auth/ja`, `/auth/odjava`; `/api/chat` i `/api/copilotkit` bez prijave → 401, tabla je javna. Uputstvo: `docs/ENTRA.md` |
| Baza korisnika i sesija | `src/core/baza/korisnici.ts`, `db/04-korisnici.sql` | Sara | Implementira `BazaKorisnika` iz `korisnici-tipovi.ts` nad PostgreSQL-om (`napraviBazuKorisnika`, `bazaKorisnikaIzOkruzenja`). Sa `DATABASE_URL` chat koristi bazu, bez njega memorijsku (`src/auth/memorijska-baza.ts`) |
| Baza (voda) | `src/core/baza/`, `db/` | Sara | PostgreSQL: šema i istorija FishNET merenja (`db/`), čitanje preko `pg` (`src/core/baza/`), alati `get_water_*` (`src/server/voda-alati.ts`) |
| Uvoz vazduha i vremena | `src/core/baza/uvoz/`, `db/03-vazduh-vreme.sql` | Luka | Open-Meteo (vreme, vazduh – model) i Sensor.Community (senzori) → tabele `merenje_vazduha`, `merenje_vremena`; sa `EKONET_IZVOR=baza` server uvozi sam (`src/server/periodicni-uvoz.ts`, `BAZA_UVOZ_MIN`) |
| K1 nad bazom | `src/core/ekonet/baza.ts`, `src/core/baza/vazduh-vreme.ts` | Luka | `EKONET_IZVOR=baza`: stanice i merenja vazduha iz baze (prognoze se ne vraćaju kao merenja) |
| Dashboard | `src/server/dashboard-alati.ts`, `src/chat/ui/dashboard.ts`, `grafikoni.ts` | Luka | Alat `get_dashboard` (samo za ekran: vazduh bez LLM saveta, senzori za mapu, vreme, voda) i `get_weather` (i za chat model); stranica: kartice, Leaflet mapa (OSM podloga), prognoza, SVG grafikoni |
| Pokretanje | `main.ts` | Sara | HTTP MCP server na portu 3001 |
| Test podaci | `fixtures/` | zajedno | Snimljeni ili izmišljeni odgovori API-ja za testove i demo režim |
| Dokumentacija | `docs/` | zajedno | `PODELA-RADA.md`, Stitch procena, beleške |

Pravila zavisnosti:
- `src/ui-a/` i `src/ui-b/` nikad ne uvoze jedno iz drugog. Zavise samo od `src/core/tipovi.ts` i `src/zajednicko/`.
- Prikazi smeju da uvoze i `src/core/vreme.ts` (čiste funkcije, bez I/O-a).
- `src/server/` ne uvozi ništa iz `src/ui-*` (zajedničke konstante idu u `src/zajednicko/`).
- `src/zajednicko/` sadrži samo konstante i čiste funkcije bez DOM-a i I/O-a; ne uvozi iz `src/server/` ni `src/ui-*`.
- `src/core/` ne uvozi ništa iz `src/server/` ni iz `src/ui-*`.
- Bazi pristupa samo server preko `src/core/baza/`; prikazi i chat je ne vide. Upiti su uvek parametrizovani (`$1`), lozinka samo u `.env` (`DATABASE_URL`).
- `src/core/pravila/` nema I/O (bez mreže, fajlova i `Date.now()`; vreme dobija kao parametar).
- `src/chat/` ne uvozi iz `src/core/`, `src/server/` ni `src/ui-*`: sa serverom razgovara samo preko MCP-a,
  kao bilo koji host. Chat model ne računa kategoriju – prepričava rezultat alata (pravila 1 i 7).
  Izuzetak: chat server (`src/chat/server.ts`) koristi `src/auth/` za prijavu, a `src/auth/` jedini sme da
  pristupa korisnicima i sesijama (`src/core/baza/korisnici*.ts`). Stranica (`src/chat/ui/`) ne vidi ni bazu ni tokene.

Dogovoreni potpisi (menjaju se samo uz dogovor):

```ts
// src/core/ekonet (Sara)
getStations(): Promise<Stanica[]>
getLatest(stationId: string): Promise<Merenje[]>
getHistory(stationId: string, hours?: number): Promise<Merenje[]>   // sirova merenja; satne vrednosti pravi K2

// src/core/pravila (Luka)
proceni(merenja: Merenje[], sada: Date): ProcenaPravila
satneVrednosti(merenja: Merenje[]): SatnaVrednost[]   // za grafikon
// status ok | stale | no_data, kategorija, određujuća veličina, opis pravila

// src/core/llm (Luka)
napraviSavet(rezultat: Omit<Rezultat, "advice" | "history">): Promise<Savet | null>
// izvor istine za potpise: tipovi EkonetKlijent, ProceniFn, SatneVrednostiFn, NapraviSavetFn u src/core/tipovi.ts
// null ako LLM nije dostupan ili izlaz ne prođe proveru
```

Tok: alat `assess_air_quality` → K1 preuzme merenja → K2 proveri svežinu i izračuna kategoriju →
K3 (samo ako je status `ok`) napiše savet → server vraća kratak tekst u `content` i ceo rezultat
u `structuredContent` → prikaz A ili B ga iscrtava.

MCP alati: `get_stations`, `get_latest`, `get_history`, `assess_air_quality` (+ `assess_air_quality_a2ui`),
`get_water_*`, `get_weather`, `get_dashboard`.
`status` je uvek jedno od: `ok`, `stale`, `no_data`, `error`.

## Pravila koja se ne krše

1. **Kategoriju kvaliteta vazduha NIKAD ne računa LLM.** Računa je samo `src/core/pravila/`.
2. **Ako su podaci zastareli ili ih nema, nema preporuke:** `category` i `advice` su `null`,
   LLM se ne poziva, korisnik dobija jasnu poruku sa vremenom poslednjeg merenja.
3. **`src/core/tipovi.ts` (tip `Rezultat` i ostali) i dogovoreni potpisi se ne menjaju bez dogovora Sare i Luke.**
   Ako zadatak traži izmenu, stani i pitaj.
4. **Obe verzije koriste iste module K1–K3.** Nikakvo dupliranje logike u `src/ui-a/` ili `src/ui-b/`.
   Prikazi samo crtaju ono što server vrati.
5. **Nedostajuća veličina se prikazuje kao „nije dostupno“, nikad kao 0.**
6. **Pragove EAQI ne izmišljaj.** Uzimaju se iz zvanične EEA tabele i stoje u jednoj
   konfiguraciji u `src/core/pravila/`. Ako nisu upisani, ostavi TODO i reci to.
7. **LLM ne sme da izmišlja brojeve ni da menja kategoriju.** Izlaz LLM-a je JSON
   `{ "savet": string, "osnov": string }` i server ga proverava pre prikaza.

## Stil koda

- TypeScript `strict`, ESM moduli. Bez `any`. Gde tip nije poznat, koristi `unknown` i Zod.
- Ulaz alata i odgovori spoljnih API-ja se uvek proveravaju Zod šemom.
- Male, čiste funkcije. Logika (`src/core/pravila/`) bez I/O-a, da bi se lako testirala.
- Vreme je uvek ISO 8601 sa zonom Europe/Belgrade. Prikaz: `16.11.2026. 09:00`.
- Tekst za korisnika je na srpskom, latinicom. Domen u kodu je na srpskom bez dijakritika (`tipovi`, `pravila`, `proceni`, `Merenje`), a MCP alati i funkcije ekoNET klijenta na engleskom (`assess_air_quality`, `getLatest`). Novo ime prati taj obrazac.
- Bez novih zavisnosti bez razloga. Ako dodaješ paket, objasni zašto.
- Biblioteke za ekran (npr. Chart.js) idu kroz Vite build, ne preko CDN linka (CSP u iframe-u).

## Testovi

- Svaka funkcija u `src/core/pravila/` ima test (`node --test`), uključujući granice svake kategorije
  i statuse `stale`, `no_data`, i slučaj kad postoji samo PM2.5 ili samo PM10.
- Testovi koriste podatke iz `fixtures/`, nikad pravi API ni pravi LLM.
- Testovi stoje pored koda: `proceni.ts` → `proceni.test.ts`.
- Pre nego što kažeš da je zadatak gotov: `npm run typecheck`, `npm test` i `npm run build` moraju da prođu.

## Git

- Nikad direktno na `main`. Grana po zadatku: `sara/<opis>` ili `luka/<opis>`. Grana živi 2–3 dana.
- Commit poruke kratko, na srpskom, sa ID-jem zadatka, npr. `T07: provera svezine podataka`.
- Pre dodira zajedničkih fajlova (`src/core/tipovi.ts`, `src/server/server.ts`, `package.json`) javi drugom.
- Spajanje samo preko Pull Request-a, posle zelenog CI-ja i pregleda drugog člana tima.
- Ne commit-uj `.env`, `node_modules/`, `dist/`, `ext-apps/`, generisane `main.js` i `server.js`.

## Bezbednost

- Ključevi (ekoNET, LLM) su samo u `.env`. U repou je `.env.example` sa imenima promenljivih, bez vrednosti.
- Ključeve nikad ne loguj i ne šalji u `structuredContent` ni u prompt.
- `ui://` resurs deklariše CSP sa najmanjim potrebnim domenima.

## Otvoreno (ne pretpostavljaj, pitaj)

- Pravi URL i autentifikacija ekoNET API-ja (do tada radimo sa `src/fixtures/`).
- Prag svežine (predlog 2 h) i period usrednjavanja (predlog: satne vrednosti, EAQI 2024).
- Koji LLM koristimo za K3 (predlog: Gemini besplatni nivo).
- Verzija A2UI kataloga (v0.9 ili v1.0).
