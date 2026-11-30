/**
 * Dogovor Sara ↔ Luka za autentifikaciju (korak 0 podele rada).
 *
 * Prijava je SAMO preko Microsoft Entra (jedna organizacija) – nema lokalne registracije ni lozinki,
 * pa se prijaviti mogu samo članovi te organizacije. Korisnik se upisuje pri prvoj prijavi.
 *
 * Sara: implementira `BazaKorisnika` nad PostgreSQL-om u src/core/baza/korisnici.ts
 *       (tabele `korisnik` i `sesija` iz db/04-korisnici.sql), npr. `napraviBazuKorisnika(izvrsi)`.
 * Luka: src/auth/ koristi samo ovaj interfejs (u testovima i u razvoju memorijsku bazu).
 *
 * Token sesije se nikad ne čuva – samo njegov SHA-256 heš (`tokenHash`).
 */

export interface Korisnik {
  id: string;
  /** Email iz Entra naloga (malim slovima). */
  email: string;
  ime: string;
  /** Object ID korisnika u Microsoft Entra (claim `oid`) – jedinstven, po njemu se korisnik prepoznaje. */
  entraOid: string;
}

export interface NoviKorisnik {
  email: string;
  ime: string;
  entraOid: string;
}

export interface BazaKorisnika {
  nadjiPoEntraOid(oid: string): Promise<Korisnik | null>;
  /** Pravi nalog pri prvoj prijavi. Ako entraOid već postoji → GreskaBaze sa kodom "zauzeto". */
  napraviKorisnika(k: NoviKorisnik): Promise<Korisnik>;
  /** Ažurira ime i email (mogu se promeniti u Entra) i beleži vreme poslednje prijave. */
  zabeleziPrijavu(korisnikId: string, podaci: { email: string; ime: string }, kada: Date): Promise<void>;
  napraviSesiju(korisnikId: string, tokenHash: string, istice: Date): Promise<void>;
  /** Korisnik čija sesija važi u trenutku `sada`, ili `null` (nema je ili je istekla). */
  nadjiSesiju(tokenHash: string, sada: Date): Promise<Korisnik | null>;
  obrisiSesiju(tokenHash: string): Promise<void>;
}
