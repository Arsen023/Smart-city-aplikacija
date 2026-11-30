/**
 * PostgreSQL implementacija `BazaKorisnika` (dogovor u korisnici-tipovi.ts) nad tabelama
 * iz db/04-korisnici.sql. Prijava je samo preko Microsoft Entra – lozinke se ne čuvaju.
 *
 * Kao i za vodu: `napraviBazuKorisnika(izvrsi)` radi nad bilo kojom funkcijom za upit
 * (u testovima lažnom), a `bazaKorisnikaIzOkruzenja(env)` pravi pravu vezu preko DATABASE_URL.
 * Upiti su uvek parametrizovani ($1), redovi se proveravaju Zod-om.
 */
import { z } from "zod";
import { GreskaBaze } from "./greske.js";
import { poveziVezu, type IzvrsiUpit } from "./index.js";
import type { BazaKorisnika, Korisnik, NoviKorisnik } from "./korisnici-tipovi.js";

const KOLONE = `id, email, ime, entra_oid`;

export const SQL_KORISNICI = {
  poEntraOid: `SELECT ${KOLONE} FROM korisnik WHERE entra_oid = $1`,
  /** $1 entra_oid, $2 email, $3 ime. */
  napraviKorisnika: `INSERT INTO korisnik (entra_oid, email, ime) VALUES ($1, $2, $3) RETURNING ${KOLONE}`,
  /** $1 id, $2 email, $3 ime, $4 vreme prijave. */
  zabeleziPrijavu: `UPDATE korisnik SET email = $2, ime = $3, poslednja_prijava = $4 WHERE id = $1`,
  /** $1 heš tokena, $2 korisnik, $3 rok. */
  napraviSesiju: `INSERT INTO sesija (token_hash, korisnik_id, istice) VALUES ($1, $2, $3)`,
  /** $1 heš tokena, $2 „sada“. Istekla sesija se ne vraća, čak i ako još nije obrisana. */
  nadjiSesiju: `SELECT k.id, k.email, k.ime, k.entra_oid
    FROM sesija s JOIN korisnik k ON k.id = s.korisnik_id
    WHERE s.token_hash = $1 AND s.istice > $2`,
  obrisiSesiju: `DELETE FROM sesija WHERE token_hash = $1`,
  /** $1 „sada“. */
  obrisiIstekle: `WITH obrisane AS (DELETE FROM sesija WHERE istice <= $1 RETURNING 1)
    SELECT count(*)::int AS broj FROM obrisane`,
} as const;

/** Entra `oid` i naš `id` su GUID/uuid. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** SHA-256 u heksu, malim slovima (hesTokena u src/auth/sesija.ts). */
const HES = /^[0-9a-f]{64}$/;

const RedKorisnika = z.object({
  id: z.string().regex(UUID),
  email: z.string().min(3),
  ime: z.string().min(1),
  entra_oid: z.string().regex(UUID),
});

export function uKorisnika(red: unknown): Korisnik {
  const r = RedKorisnika.safeParse(red);
  if (!r.success) throw new GreskaBaze("neispravan_red", "Red iz baze nije očekivanog oblika.", { cause: r.error });
  return { id: r.data.id, email: r.data.email, ime: r.data.ime, entraOid: r.data.entra_oid.toLowerCase() };
}

/** Email malim slovima i bez razmaka; ime bez razmaka, a ako ga nema – email. */
export function srediPodatke(p: { email: string; ime: string }): { email: string; ime: string } {
  const email = p.email?.trim().toLowerCase() ?? "";
  if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new RangeError("email nije ispravan");
  return { email, ime: p.ime?.trim() || email };
}

function proveriOid(oid: string): string {
  const o = oid?.trim().toLowerCase() ?? "";
  if (!UUID.test(o)) throw new RangeError("entraOid mora biti GUID iz Entra tokena");
  return o;
}

function proveriDatum(d: Date, ime: string): Date {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) throw new RangeError(`${ime} nije ispravan datum`);
  return d;
}

/** Kod greške iz PostgreSQL-a (23505 = već postoji). */
const pgKod = (e: unknown) => (typeof e === "object" && e !== null && "code" in e ? String(e.code) : undefined);

export type BazaKorisnikaPg = BazaKorisnika & {
  /** Briše istekle sesije (za povremeno čišćenje); vraća koliko je obrisano. */
  obrisiIstekleSesije(sada: Date): Promise<number>;
  zatvori(): Promise<void>;
};

export function napraviBazuKorisnika(
  izvrsi: IzvrsiUpit,
  zatvori: () => Promise<void> = async () => {},
): BazaKorisnikaPg {
  const upit = async (sql: string, parametri?: unknown[]) => {
    try {
      return (await izvrsi(sql, parametri)).rows;
    } catch (e) {
      if (e instanceof GreskaBaze) throw e;
      // Isti Entra nalog ili isti email već postoji (jedinstveni indeksi u 04-korisnici.sql).
      if (pgKod(e) === "23505") throw new GreskaBaze("zauzeto", "Nalog već postoji.", { cause: e });
      throw new GreskaBaze("nedostupna", "Baza trenutno nije dostupna.", { cause: e });
    }
  };

  return {
    async nadjiPoEntraOid(oid) {
      const o = oid?.trim().toLowerCase() ?? "";
      if (!UUID.test(o)) return null;
      const [red] = await upit(SQL_KORISNICI.poEntraOid, [o]);
      return red === undefined ? null : uKorisnika(red);
    },

    async napraviKorisnika(k: NoviKorisnik) {
      const oid = proveriOid(k.entraOid);
      const { email, ime } = srediPodatke(k);
      const [red] = await upit(SQL_KORISNICI.napraviKorisnika, [oid, email, ime]);
      return uKorisnika(red);
    },

    async zabeleziPrijavu(korisnikId, podaci, kada) {
      if (!UUID.test(korisnikId)) throw new RangeError("korisnikId nije uuid");
      const { email, ime } = srediPodatke(podaci);
      await upit(SQL_KORISNICI.zabeleziPrijavu, [korisnikId, email, ime, proveriDatum(kada, "kada")]);
    },

    async napraviSesiju(korisnikId, tokenHash, istice) {
      if (!UUID.test(korisnikId)) throw new RangeError("korisnikId nije uuid");
      if (!HES.test(tokenHash)) throw new RangeError("tokenHash mora biti SHA-256: 64 heks znaka, malim slovima");
      await upit(SQL_KORISNICI.napraviSesiju, [tokenHash, korisnikId, proveriDatum(istice, "istice")]);
    },

    async nadjiSesiju(tokenHash, sada) {
      // Heš pravi src/auth iz kolačića; sve što nije ispravan heš = nema sesije, bez upita.
      if (typeof tokenHash !== "string" || !HES.test(tokenHash)) return null;
      const [red] = await upit(SQL_KORISNICI.nadjiSesiju, [tokenHash, proveriDatum(sada, "sada")]);
      return red === undefined ? null : uKorisnika(red);
    },

    async obrisiSesiju(tokenHash) {
      if (typeof tokenHash !== "string" || !HES.test(tokenHash)) return;
      await upit(SQL_KORISNICI.obrisiSesiju, [tokenHash]);
    },

    async obrisiIstekleSesije(sada) {
      const [red] = (await upit(SQL_KORISNICI.obrisiIstekle, [proveriDatum(sada, "sada")])) as { broj?: number }[];
      return Number(red?.broj ?? 0);
    },

    zatvori,
  };
}

/**
 * Baza korisnika iz DATABASE_URL. Veza se otvara tek pri prvom upitu, pa se ovo može
 * pozvati odmah pri pokretanju servera (bez await). Ista baza kao za merenja.
 */
export function bazaKorisnikaIzOkruzenja(env: Record<string, string | undefined> = process.env): BazaKorisnikaPg {
  let veza: ReturnType<typeof poveziVezu> | null = null;
  const dohvati = () => {
    if (!veza) {
      veza = poveziVezu(env);
      veza.catch(() => {
        veza = null; // sledeći upit pokušava ponovo
      });
    }
    return veza;
  };
  return napraviBazuKorisnika(
    async (sql, parametri) => (await dohvati()).izvrsi(sql, parametri),
    async () => {
      if (veza) await (await veza).zatvori();
    },
  );
}
