/**
 * Sesije: nasumičan token u httpOnly kolačiću; u bazi se čuva samo njegov SHA-256 heš,
 * pa ni čitanje baze ne daje upotrebljiv token.
 */
import { createHash, randomBytes } from "node:crypto";

export const KOLACIC = "sc_sesija";
export const TRAJANJE_SESIJE_MS = 7 * 24 * 60 * 60 * 1000;

export function noviToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hesTokena(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Vrednost jednog kolačića iz zaglavlja `Cookie` (bez dodatnog paketa). */
export function procitajKolacic(zaglavlje: string | undefined, ime: string): string | null {
  if (!zaglavlje) return null;
  for (const deo of zaglavlje.split(";")) {
    const i = deo.indexOf("=");
    if (i < 0) continue;
    if (deo.slice(0, i).trim() === ime) {
      try {
        return decodeURIComponent(deo.slice(i + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Zaglavlje `Set-Cookie` za kolačić; `maxAgeS = 0` briše kolačić. Secure samo kad je sajt na HTTPS-u. */
export function napraviKolacic(ime: string, vrednost: string, maxAgeS: number, sigurno: boolean, putanja = "/"): string {
  return [
    `${ime}=${encodeURIComponent(vrednost)}`,
    `Path=${putanja}`,
    `Max-Age=${maxAgeS}`,
    "HttpOnly",
    "SameSite=Lax",
    ...(sigurno ? ["Secure"] : []),
  ].join("; ");
}
