# Prijava preko Microsoft Entra ID

Chat (verzija A i B) koristi samo prijavljeni korisnik. Prijava je **samo preko Microsoft Entra ID,
nalogom jedne organizacije** – nema lokalne registracije ni lozinki, pa nalog ne može da napravi
bilo ko. Kontrolna tabla ostaje javna. Korisnik se u bazu upisuje pri prvoj prijavi.

## 1. Registracija aplikacije (jednom, administrator organizacije)

1. [Microsoft Entra admin center](https://entra.microsoft.com) → **Identity → Applications → App registrations → New registration**.
2. **Name:** `Smart City chat`.
3. **Supported account types:** *Accounts in this organizational directory only (Single tenant)*.
4. **Redirect URI:** platforma **Web**, adresa `http://localhost:3010/auth/entra/povratak`
   (za server na drugoj adresi – ta adresa, obavezno HTTPS).
5. **Register.** Sa stranice *Overview* prepišite:
   - **Directory (tenant) ID** → `ENTRA_TENANT_ID`
   - **Application (client) ID** → `ENTRA_CLIENT_ID`
6. **Certificates & secrets → New client secret** → kopirajte *Value* (vidi se samo jednom) → `ENTRA_CLIENT_SECRET`.
7. **API permissions:** podrazumevano `Microsoft Graph → User.Read` je dovoljno (koriste se `openid`, `profile`, `email`).
   Ako organizacija traži, administrator klikne **Grant admin consent**.
8. Ako chat treba da koristi samo deo organizacije (npr. studenti na praksi): **Enterprise applications** →
   ova aplikacija → **Properties → Assignment required = Yes**, pa u **Users and groups** dodati tu grupu.

## 2. `.env`

```
ENTRA_TENANT_ID=…
ENTRA_CLIENT_ID=…
ENTRA_CLIENT_SECRET=…
ENTRA_REDIRECT_URI=http://localhost:3010/auth/entra/povratak
```

Tajna je samo u `.env` (koji se ne commituje). Kad sajt radi preko HTTPS-a: `AUTH_SIGURNI_KOLACICI=1`.

## 3. Kako radi

- `/auth/entra/prijava` → Microsoft prijava (authorization code + PKCE, `state` vezan za pregledač).
- `/auth/entra/povratak` → server proveri kod, uzme ID token i odbije nalog iz druge organizacije (`tid`).
- Sesija: nasumičan token u `httpOnly` kolačiću (7 dana); u bazi je samo njegov SHA-256 heš.
- `/auth/ja` – ko je prijavljen; `/auth/odjava` – briše sesiju.
- `/api/chat` i `/api/copilotkit` bez prijave vraćaju 401.

Kod: `src/auth/` (Luka), baza korisnika i sesija: `src/core/baza/korisnici.ts`, `db/04-korisnici.sql` (Sara).
Sa `DATABASE_URL` u `.env` korisnici i sesije su u PostgreSQL-u (prvo pokrenuti `db/04-korisnici.sql`);
bez njega server koristi memorijsku bazu (nalozi i sesije nestaju pri restartu).
