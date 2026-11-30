/**
 * Prijava na chat preko Microsoft Entra (samo jedna organizacija) – nema lokalne registracije ni lozinki.
 * Rute: /auth/entra/prijava → Microsoft → /auth/entra/povratak, /auth/odjava, /auth/ja.
 * `zahtevajPrijavu` štiti API chata (/api/chat, /api/copilotkit); kontrolna tabla ostaje javna.
 *
 * Bezbednost: token sesije samo kao heš u bazi i u httpOnly kolačiću; Entra tok sa `state`
 * vezanim za pregledač (kolačić) i PKCE; POST sa drugog sajta se odbija (Origin – CSRF).
 */
import express, { type NextFunction, type Request, type Response, type Router } from "express";
import { randomBytes } from "node:crypto";
import type { BazaKorisnika, Korisnik } from "../core/baza/korisnici-tipovi.js";
import { hesTokena, KOLACIC, napraviKolacic, noviToken, procitajKolacic, TRAJANJE_SESIJE_MS } from "./sesija.js";

/** Prijava preko Microsoft Entra (implementacija: src/auth/entra.ts, u testovima lažna). */
export interface EntraKlijent {
  /** Adresa Microsoft prijave i PKCE verifier za taj pokušaj. */
  pocni(stanje: string): Promise<{ url: string; verifier: string }>;
  /** Zamenjuje kod za podatke o korisniku (proveren ID token naše organizacije). */
  zavrsi(kod: string, verifier: string): Promise<{ oid: string; email: string; ime: string }>;
}

export interface OpcijePrijave {
  baza: BazaKorisnika;
  /** `null` dok Entra nije podešena u .env – tada se chat ne može koristiti. */
  entra: EntraKlijent | null;
  /** Secure kolačići (samo kad je sajt na HTTPS-u). */
  sigurno?: boolean;
  sada?: () => Date;
  /** Gde se korisnik vraća posle prijave. */
  povratak?: string;
}

const KOLACIC_ENTRA = "sc_entra_stanje";
const ENTRA_ROK_MS = 10 * 60 * 1000;

/** POST iz drugog sajta se odbija (CSRF). Zahtev bez Origin zaglavlja (npr. curl) se propušta. */
export function istoPoreklo(req: Pick<Request, "headers">): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

/** Korisnik iz kolačića sesije, ili `null`. */
export async function korisnikIzZahteva(req: Pick<Request, "headers">, baza: BazaKorisnika, sada: Date): Promise<Korisnik | null> {
  const token = procitajKolacic(req.headers.cookie, KOLACIC);
  if (!token) return null;
  try {
    return await baza.nadjiSesiju(hesTokena(token), sada);
  } catch {
    return null;
  }
}

/** Middleware: bez važeće sesije → 401. Prijavljeni korisnik je u `res.locals.korisnik`. */
export function zahtevajPrijavu(opcije: Pick<OpcijePrijave, "baza" | "sada">) {
  const sada = opcije.sada ?? (() => new Date());
  return async (req: Request, res: Response, next: NextFunction) => {
    const korisnik = await korisnikIzZahteva(req, opcije.baza, sada());
    if (!korisnik) {
      res.status(401).json({ greska: "Prijavite se preko Microsoft naloga da biste koristili chat." });
      return;
    }
    res.locals.korisnik = korisnik;
    next();
  };
}

export function napraviRuterPrijave(opcije: OpcijePrijave): Router {
  const { baza, entra } = opcije;
  const sigurno = opcije.sigurno ?? false;
  const sada = opcije.sada ?? (() => new Date());
  const povratak = opcije.povratak ?? "/?chat=1";
  /** Započeti pokušaji prijave: stanje → PKCE verifier (u memoriji, kratko). */
  const pokusaji = new Map<string, { verifier: string; istice: number }>();
  const ruter = express.Router();

  const javno = (k: Korisnik) => ({ ime: k.ime, email: k.email });

  ruter.post("/auth/odjava", async (req, res) => {
    if (!istoPoreklo(req)) {
      res.status(403).json({ greska: "Zahtev nije dozvoljen." });
      return;
    }
    const token = procitajKolacic(req.headers.cookie, KOLACIC);
    if (token) await baza.obrisiSesiju(hesTokena(token)).catch(() => {});
    res.append("Set-Cookie", napraviKolacic(KOLACIC, "", 0, sigurno));
    res.json({ ok: true });
  });

  ruter.get("/auth/ja", async (req, res) => {
    const k = await korisnikIzZahteva(req, baza, sada());
    res.json({ korisnik: k ? javno(k) : null, entra: entra !== null });
  });

  ruter.get("/auth/entra/prijava", async (_req, res) => {
    if (!entra) {
      res.status(503).send("Prijava preko Microsoft-a nije podešena (ENTRA_* u .env).");
      return;
    }
    const sad = Date.now();
    for (const [s, p] of pokusaji) if (p.istice < sad) pokusaji.delete(s);
    const stanje = randomBytes(24).toString("base64url");
    try {
      const { url, verifier } = await entra.pocni(stanje);
      pokusaji.set(stanje, { verifier, istice: sad + ENTRA_ROK_MS });
      // Stanje je vezano i za ovaj pregledač (kolačić) – zaštita od podmetnute prijave.
      res.append("Set-Cookie", napraviKolacic(KOLACIC_ENTRA, stanje, ENTRA_ROK_MS / 1000, sigurno, "/auth/entra"));
      res.redirect(302, url);
    } catch (e) {
      console.error(`[auth] Entra početak: ${e instanceof Error ? e.message : "greška"}`);
      res.redirect(302, `${povratak}&greska=entra`);
    }
  });

  ruter.get("/auth/entra/povratak", async (req, res) => {
    res.append("Set-Cookie", napraviKolacic(KOLACIC_ENTRA, "", 0, sigurno, "/auth/entra"));
    const neuspeh = () => res.redirect(302, `${povratak}&greska=entra`);
    const stanje = typeof req.query.state === "string" ? req.query.state : "";
    const kod = typeof req.query.code === "string" ? req.query.code : "";
    const pokusaj = pokusaji.get(stanje);
    pokusaji.delete(stanje);
    if (!entra || !kod || !pokusaj || pokusaj.istice < Date.now() || procitajKolacic(req.headers.cookie, KOLACIC_ENTRA) !== stanje) {
      neuspeh();
      return;
    }
    try {
      const podaci = await entra.zavrsi(kod, pokusaj.verifier);
      const email = podaci.email.toLowerCase();
      const ime = podaci.ime || email;
      const k = (await baza.nadjiPoEntraOid(podaci.oid)) ?? (await baza.napraviKorisnika({ email, ime, entraOid: podaci.oid }));
      const token = noviToken();
      const kada = sada();
      await baza.napraviSesiju(k.id, hesTokena(token), new Date(kada.getTime() + TRAJANJE_SESIJE_MS));
      await baza.zabeleziPrijavu(k.id, { email, ime }, kada);
      res.append("Set-Cookie", napraviKolacic(KOLACIC, token, TRAJANJE_SESIJE_MS / 1000, sigurno));
      res.redirect(302, povratak);
    } catch (e) {
      console.error(`[auth] Entra povratak: ${e instanceof Error ? e.message : "greška"}`);
      neuspeh();
    }
  });

  return ruter;
}
