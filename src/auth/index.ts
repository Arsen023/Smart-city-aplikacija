/**
 * Prijava za chat server (jedini ulaz iz src/chat/server.ts u src/auth/).
 *
 * Baza korisnika: sa DATABASE_URL u .env – PostgreSQL (src/core/baza/korisnici.ts, tabele iz
 * db/04-korisnici.sql); bez njega memorijska baza (nalozi i sesije nestaju pri restartu servera).
 */
import type { BazaKorisnika } from "../core/baza/korisnici-tipovi.js";
import { bazaKorisnikaIzOkruzenja } from "../core/baza/korisnici.js";
import { napraviEntraKlijent, procitajPodesavanjaEntra } from "./entra.js";
import { napraviMemorijskuBazu } from "./memorijska-baza.js";
import { napraviRuterPrijave, zahtevajPrijavu, type EntraKlijent } from "./rute.js";

type Okruzenje = Readonly<Record<string, string | undefined>>;

/** PostgreSQL kad je DATABASE_URL podešen, inače memorijska baza (razvoj bez baze). */
function izaberiBazu(env: Okruzenje): BazaKorisnika {
  if (env.DATABASE_URL?.trim()) {
    console.log("[auth] korisnici i sesije: PostgreSQL (DATABASE_URL)");
    return bazaKorisnikaIzOkruzenja(env);
  }
  console.log("[auth] DATABASE_URL nije podešen – korisnici i sesije u memoriji (nestaju pri restartu)");
  return napraviMemorijskuBazu();
}

export function napraviPrijavu(env: Okruzenje = process.env, baza: BazaKorisnika = izaberiBazu(env)) {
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
