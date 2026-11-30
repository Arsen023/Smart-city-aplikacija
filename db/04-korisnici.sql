-- Korisnici i sesije za prijavu preko Microsoft Entra (samo nalozi jedne organizacije, docs/ENTRA.md).
-- Pokreće se posle 01–03. Ponovno pokretanje ne briše podatke.
-- Lozinke se ne čuvaju: registracije lozinkom nema, korisnik se upisuje pri prvoj Microsoft prijavi.
-- Potrebno: PostgreSQL 13+ (gen_random_uuid()).

CREATE TABLE IF NOT EXISTS korisnik (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    entra_oid          uuid NOT NULL,                     -- `oid` iz Entra tokena, trajni id korisnika u organizaciji
    email              text NOT NULL,                     -- uvek malim slovima (upisuje src/core/baza/korisnici.ts)
    ime                text NOT NULL,                     -- ime za prikaz
    napravljen         timestamptz NOT NULL DEFAULT now(),
    poslednja_prijava  timestamptz,                       -- upisuje zabeleziPrijavu()
    CONSTRAINT korisnik_entra_oid_jedinstven UNIQUE (entra_oid),
    CONSTRAINT korisnik_email_ispravan CHECK (email = lower(btrim(email)) AND email LIKE '%_@_%'),
    CONSTRAINT korisnik_ime_nije_prazno CHECK (btrim(ime) <> '')
);

-- Jedan email = jedan korisnik, bez obzira na velika i mala slova.
CREATE UNIQUE INDEX IF NOT EXISTS korisnik_email_jedinstven ON korisnik (lower(email));

COMMENT ON TABLE korisnik IS 'Korisnici aplikacije; upisuju se pri prvoj prijavi preko Microsoft Entra.';

-- Sesija = jedna prijava u jednom pregledaču. Token je u kolačiću, ovde je samo njegov SHA-256 heš.
CREATE TABLE IF NOT EXISTS sesija (
    token_hash   char(64) PRIMARY KEY,
    korisnik_id  uuid NOT NULL REFERENCES korisnik(id) ON DELETE CASCADE,   -- brisanje korisnika briše i sesije
    napravljena  timestamptz NOT NULL DEFAULT now(),
    istice       timestamptz NOT NULL,
    CONSTRAINT sesija_hash_heks CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT sesija_rok CHECK (istice > napravljena)
);

-- Za brisanje isteklih sesija i za odjavu svih sesija jednog korisnika.
CREATE INDEX IF NOT EXISTS sesija_istice ON sesija (istice);
CREATE INDEX IF NOT EXISTS sesija_korisnik ON sesija (korisnik_id);

COMMENT ON TABLE sesija IS 'Prijave korisnika; nadjiSesiju ne vraća istekle, a obrisiIstekleSesije() ih briše.';

-- Prava za aplikacionu ulogu, ako postoji (kod Sare: smartcity_app). Bez ovoga server dobija „permission denied“.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'smartcity_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON korisnik, sesija TO smartcity_app;
    END IF;
END
$$;
