/**
 * BazaKorisnika u memoriji – za testove i za razvoj dok ne postoji PostgreSQL sloj
 * (src/core/baza/korisnici.ts, Sara). Nalozi i sesije nestaju pri restartu servera.
 */
import { randomUUID } from "node:crypto";
import { GreskaBaze } from "../core/baza/greske.js";
import type { BazaKorisnika, Korisnik, NoviKorisnik } from "../core/baza/korisnici-tipovi.js";

export function napraviMemorijskuBazu(): BazaKorisnika & { brojKorisnika(): number } {
  const korisnici = new Map<string, Korisnik & { poslednjaPrijava: Date | null }>();
  const sesije = new Map<string, { korisnikId: string; istice: Date }>();
  const javno = ({ id, email, ime, entraOid }: Korisnik): Korisnik => ({ id, email, ime, entraOid });

  return {
    brojKorisnika: () => korisnici.size,
    async nadjiPoEntraOid(oid) {
      for (const r of korisnici.values()) if (r.entraOid === oid) return javno(r);
      return null;
    },
    async napraviKorisnika(k: NoviKorisnik) {
      for (const r of korisnici.values()) {
        if (r.entraOid === k.entraOid) throw new GreskaBaze("zauzeto", "Nalog već postoji.");
      }
      const red = { id: randomUUID(), ...k, poslednjaPrijava: null };
      korisnici.set(red.id, red);
      return javno(red);
    },
    async zabeleziPrijavu(korisnikId, podaci, kada) {
      const r = korisnici.get(korisnikId);
      if (r) Object.assign(r, podaci, { poslednjaPrijava: kada });
    },
    async napraviSesiju(korisnikId, tokenHash, istice) {
      sesije.set(tokenHash, { korisnikId, istice });
    },
    async nadjiSesiju(tokenHash, sada) {
      const s = sesije.get(tokenHash);
      if (!s || s.istice.getTime() <= sada.getTime()) return null;
      const r = korisnici.get(s.korisnikId);
      return r ? javno(r) : null;
    },
    async obrisiSesiju(tokenHash) {
      sesije.delete(tokenHash);
    },
  };
}
