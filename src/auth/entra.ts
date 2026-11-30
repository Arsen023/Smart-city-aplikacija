/**
 * Prijava preko Microsoft Entra ID – zvanična Microsoft biblioteka @azure/msal-node.
 * OAuth 2.0 authorization code tok sa PKCE, samo za JEDNU organizaciju (tenant):
 * ostali Microsoft nalozi ne mogu da se prijave, a ni da naprave nalog kod nas.
 *
 * Podešavanje (registracija aplikacije u Entra admin centru, vidi docs) ide u .env:
 *   ENTRA_TENANT_ID, ENTRA_CLIENT_ID, ENTRA_CLIENT_SECRET, ENTRA_REDIRECT_URI.
 * Tajna se nikad ne loguje.
 */
import { ConfidentialClientApplication, CryptoProvider } from "@azure/msal-node";
import type { EntraKlijent } from "./rute.js";

type Okruzenje = Readonly<Record<string, string | undefined>>;

const OBLASTI = ["openid", "profile", "email"];
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const PODRAZUMEVANI_POVRATAK = "http://localhost:3010/auth/entra/povratak";

export interface PodesavanjaEntra {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

/**
 * Čita ENTRA_* iz okruženja. Bez njih → null (prijava isključena). Tenant mora biti GUID jedne
 * organizacije – „common“/„organizations“ bi pustili bilo koji Microsoft nalog.
 */
export function procitajPodesavanjaEntra(env: Okruzenje): PodesavanjaEntra | null {
  const tenantId = env.ENTRA_TENANT_ID?.trim();
  const clientId = env.ENTRA_CLIENT_ID?.trim();
  const clientSecret = env.ENTRA_CLIENT_SECRET?.trim();
  if (!tenantId || !clientId || !clientSecret) return null;
  if (!GUID.test(tenantId)) throw new Error("ENTRA_TENANT_ID mora biti ID jedne organizacije (GUID), ne „common“ ili „organizations“.");
  if (!GUID.test(clientId)) throw new Error("ENTRA_CLIENT_ID mora biti GUID (Application (client) ID).");
  return { tenantId, clientId, clientSecret, redirectUri: env.ENTRA_REDIRECT_URI?.trim() || PODRAZUMEVANI_POVRATAK };
}

/** Podaci o korisniku iz ID tokena; odbija token iz druge organizacije. */
export function korisnikIzClaims(
  claims: Record<string, unknown> | undefined,
  tenantId: string,
): { oid: string; email: string; ime: string } {
  const tid = claims?.tid;
  const oid = claims?.oid;
  if (typeof tid !== "string" || tid.toLowerCase() !== tenantId.toLowerCase()) throw new Error("Nalog nije iz naše organizacije.");
  if (typeof oid !== "string" || !oid) throw new Error("ID token nema oid.");
  const email = [claims?.email, claims?.preferred_username].find((x): x is string => typeof x === "string" && x.includes("@"));
  if (!email) throw new Error("ID token nema email.");
  const ime = typeof claims?.name === "string" && claims.name.trim() ? claims.name.trim() : email;
  return { oid, email, ime };
}

export function napraviEntraKlijent(p: PodesavanjaEntra): EntraKlijent {
  const app = new ConfidentialClientApplication({
    auth: {
      clientId: p.clientId,
      authority: `https://login.microsoftonline.com/${p.tenantId}`,
      clientSecret: p.clientSecret,
    },
  });
  const kripto = new CryptoProvider();

  return {
    async pocni(stanje) {
      const { verifier, challenge } = await kripto.generatePkceCodes();
      const url = await app.getAuthCodeUrl({
        scopes: OBLASTI,
        redirectUri: p.redirectUri,
        state: stanje,
        codeChallenge: challenge,
        codeChallengeMethod: "S256",
        prompt: "select_account",
      });
      return { url, verifier };
    },
    async zavrsi(kod, verifier) {
      const r = await app.acquireTokenByCode({ code: kod, scopes: OBLASTI, redirectUri: p.redirectUri, codeVerifier: verifier });
      return korisnikIzClaims(r.idTokenClaims as Record<string, unknown> | undefined, p.tenantId);
    },
  };
}
