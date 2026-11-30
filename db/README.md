# Baza: istorija merenja kvaliteta vode (FishNET)

| Fajl | Šta radi |
|---|---|
| `01-sema.sql` | Pravi tabele `uredjaj` i `merenje_vode` i indeks. |
| `02-istorija.sql` | Upisuje uređaj `fishnet-1` i 136 merenja iz `podaci/historydata.json`. |
| `podaci/historydata.json` | Originalni odgovor `historydata` iz API-ja (bez ključa). |
| `03-vazduh-vreme.sql` | Dodaje `izvor`, `lat`, `lon` u `uredjaj` i tabele `merenje_vazduha` i `merenje_vremena`. Podatke upisuje `npm run baza:uvoz`. |

## Vazduh i vreme iz javnih izvora

Posle `01` i `02` pokreni `03-vazduh-vreme.sql` u Query Tool-u (F5), pa u terminalu:

```powershell
npm run baza:uvoz
```

| Izvor | Uređaj u bazi | Šta upisuje |
|---|---|---|
| Open-Meteo (vreme) | `open-meteo-vreme-ns` | satno: temperatura, vlažnost, vetar, padavine, WMO kod; 24 h unazad i 48 h prognoze |
| Open-Meteo (vazduh, model CAMS) | `open-meteo-vazduh-ns` | satno: PM2.5, PM10, NO₂, O₃ i EAQI koji računa izvor (`eaqi_izvor`) |
| Sensor.Community | `sc-<id senzora>` | stvarni senzori u krugu od 5 km oko Novog Sada: PM2.5/PM10, a sa BME280 temperatura i vlažnost |

- Ključ nije potreban. Lokacija je `NOVI_SAD` u `src/core/baza/uvoz/izvori.ts`.
- `prognoza = true` znači vrednost za budući sat. Ponovni uvoz ažurira isti sat, pa prognoza vremenom postaje stvarna vrednost; duplikata nema.
- Svaki uvoz dodaje nova merenja – pokretanje na sat vremena puni istoriju.
- Open-Meteo vazduh je **procena modela**, ne merenje; Sensor.Community su jeftini senzori građana. Na ekranu to treba naglasiti.
- Kategoriju kvaliteta vazduha u aplikaciji i dalje računa `src/core/pravila`, ne `eaqi_izvor`.
- Alati za vodu (`get_water_*`) vide samo uređaje tipa `kvalitet vode`.

Oba SQL fajla mogu da se pokrenu više puta: ništa se ne briše i ne duplira.

## Korisnici i prijava (Microsoft Entra)

`04-korisnici.sql` pravi tabele `korisnik` i `sesija` za prijavu na chat. Pokreće se jednom, posle 01–03,
u pgAdmin-u (Query Tool na bazi `smartcity`, otvori fajl pa Execute) ili:

```powershell
psql -U postgres -d smartcity -f db/04-korisnici.sql
```

- Prijava je **samo** preko Microsoft naloga jedne organizacije; lozinke se ne čuvaju. Registracija aplikacije u Entra: `docs/ENTRA.md`.
- Korisnik se upisuje pri prvoj prijavi. Prepoznaje se po Entra `oid`; email je jedinstven bez obzira na velika i mala slova.
- U tabeli `sesija` je samo SHA-256 heš tokena iz kolačića, nikad sam token.
- Fajl sam daje prava ulozi `smartcity_app`, ako ona postoji.
- Chat server koristi ovu bazu kad je `DATABASE_URL` podešen; bez njega korisnici i sesije su u memoriji.

Provera posle prve prijave:

```sql
SELECT email, ime, poslednja_prijava FROM korisnik;
SELECT korisnik_id, istice FROM sesija;
```

## Pokretanje u pgAdmin-u

1. Levo: **Servers → PostgreSQL → Databases**, desni klik → **Create → Database…**, ime `smartcity` → **Save**.
2. Klikni na bazu `smartcity`, pa gore **Tools → Query Tool**.
3. **Open File** (ikonica fascikle) → `db/01-sema.sql` → **Execute** (F5).
4. Isto za `db/02-istorija.sql`.
5. Provera:
   ```sql
   SELECT count(*), min(vreme), max(vreme) FROM merenje_vode;   -- 136 redova
   ```

## Šta je odlučeno i šta treba proveriti

- **Prazni zapisi:** 100 od 236 zapisa ima sve vrednosti `null` (uređaj se javio bez merenja). Oni se ne upisuju; tabela ih i odbija (`CHECK`).
- **Vreme:** u API-ju je bez zone (`2023-01-23T00:07:59`). Upisuje se kao **UTC**, jer `currentdata` vreme kasni tačno sat za našim lokalnim. **Potvrditi sa DunavNET-om.**
- **Uređaj:** API ne vraća `deviceId` u odgovoru, pa je uređaj nazvan `fishnet-1`. Kad dobijemo prave id-jeve, upisati ih u `uredjaj.id`.
- **Jedinice** (mV, mg/L, %, ppm…) su pretpostavka – potvrditi.
- **`dc02` u API-ju** (nula umesto slova O) je u bazi `dco2`.
- **`currentdata`** se ne čuva u bazi: ide direktno na dashboard (poslednje stanje uređaja).
