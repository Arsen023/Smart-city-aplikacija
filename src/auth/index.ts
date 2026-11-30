/**
 * Prijava za chat server (jedini ulaz iz src/chat/server.ts u src/auth/).
 *
 * Baza korisnika: dok Sarin PostgreSQL sloj (src/core/baza/korisnici.ts) nije spojen, koristi se
 * memorijska baza – nalozi i sesije nestaju pri restartu servera.
 * TODO(Sara, auth-baza): zameniti sa napraviBazuKorisnika((await poveziVezu()).izvrsi).
 */
import type { BazaKorisnika } from "../core/baza/korisnici-tipovi.js";
import { napraviEntraKlijent, procitajPodesavanjaEntra } from "./entra.js";
import { napraviMemorijskuBazu } from "./memorijska-baza.js";
import { napraviRuterPrijave, zahtevajPrijavu, type EntraKlijent } from "./rute.js";

type Okruzenje = Readonly<Record<string, string | undefined>>;

export function napraviPrijavu(env: Okruzenje = process.env, baza: BazaKorisnika = napraviMemorijskuBazu()) {
  let entra: EntraKlijent | null = null;
  try {
    const p = procitajPodesavanjaEntra(env);
    if (p) entra = napraviEntraKlijent(p);
    console.log(
      p
        ? `[auth] prijava preko Microsoft Entra (tenant ${p.tenantId.slice(0, 8)}…), povratak ${p.redirectUri}`
        : "[auth] ENTRA_* nisu podešeni u .env – prijava nije moguća, chat je zaključan",
    );
  } catch (e) {
    console.error(`[auth] Entra podešavanje: ${e instanceof Error ? e.message : "greška"}`);
  }
  const sigurno = env.AUTH_SIGURNI_KOLACICI === "1" || env.NODE_ENV === "production";
  return {
    ruter: napraviRuterPrijave({ baza, entra, sigurno }),
    zahtevaj: zahtevajPrijavu({ baza }),
  };
}
