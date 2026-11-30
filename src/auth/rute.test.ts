import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import express from "express";
import { napraviMemorijskuBazu } from "./memorijska-baza.js";
import { napraviRuterPrijave, zahtevajPrijavu, type EntraKlijent } from "./rute.js";
import { hesTokena, procitajKolacic } from "./sesija.js";

describe("sesije", () => {
  it("kolačić i heš tokena", () => {
    assert.equal(procitajKolacic("a=1; sc_sesija=abc%3D; b=2", "sc_sesija"), "abc=");
    assert.equal(procitajKolacic(undefined, "sc_sesija"), null);
    assert.equal(hesTokena("t").length, 64);
  });
});

/** Mali HTTP server sa rutama prijave i zaštićenim /api/chat. */
async function pokreni(entra: EntraKlijent | null) {
  const baza = napraviMemorijskuBazu();
  const app = express();
  app.use(napraviRuterPrijave({ baza, entra }));
  app.post("/api/chat", zahtevajPrijavu({ baza }), (_req, res) => res.json({ ok: true, ime: res.locals.korisnik.ime }));
  const server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  return { baza, server, adresa: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

const prviKolacic = (r: Response, ime: string) =>
  (r.headers.getSetCookie?.() ?? [r.headers.get("set-cookie") ?? ""]).find((c) => c.startsWith(`${ime}=`))?.split(";")[0] ?? "";

describe("prijava preko Microsoft Entra", () => {
  let korisnikIzEntra = { oid: "oid-1", email: "Ana@Org.rs", ime: "Ana" };
  const entra: EntraKlijent = {
    pocni: async (stanje) => ({ url: `https://login.example/authorize?state=${stanje}`, verifier: "v" }),
    zavrsi: async (kod, verifier) => {
      if (kod !== "kod-ok" || verifier !== "v") throw new Error("pogrešan kod");
      return korisnikIzEntra;
    },
  };
  let t: Awaited<ReturnType<typeof pokreni>>;
  before(async () => (t = await pokreni(entra)));
  after(() => t.server.close());

  const post = (put: string, zaglavlja: Record<string, string> = {}) => fetch(t.adresa + put, { method: "POST", headers: zaglavlja });

  /** Ceo tok: početak → (Microsoft) → povratak sa kodom; vraća odgovor povratka. */
  async function prijaviSe(kod = "kod-ok", saKolacicem = true) {
    const start = await fetch(`${t.adresa}/auth/entra/prijava`, { redirect: "manual" });
    assert.equal(start.status, 302);
    const stanje = new URL(start.headers.get("location")!).searchParams.get("state")!;
    const kolacic = prviKolacic(start, "sc_entra_stanje");
    return fetch(`${t.adresa}/auth/entra/povratak?code=${kod}&state=${stanje}`, {
      redirect: "manual",
      headers: saKolacicem ? { Cookie: kolacic } : {},
    });
  }

  it("bez prijave chat vraća 401, a /auth/ja kaže da Entra postoji", async () => {
    assert.equal((await post("/api/chat")).status, 401);
    assert.deepEqual(await (await fetch(`${t.adresa}/auth/ja`)).json(), { korisnik: null, entra: true });
  });

  it("uspešna prijava: nalog se pravi pri prvoj prijavi, sesija u httpOnly kolačiću, chat radi", async () => {
    const r = await prijaviSe();
    assert.equal(r.headers.get("location"), "/?chat=1");
    const sesija = prviKolacic(r, "sc_sesija");
    assert.ok(sesija);
    assert.ok((r.headers.getSetCookie?.() ?? []).some((c) => c.startsWith("sc_sesija=") && /HttpOnly; SameSite=Lax/.test(c)));
    assert.deepEqual(await (await post("/api/chat", { Cookie: sesija })).json(), { ok: true, ime: "Ana" });
    const ja = await (await fetch(`${t.adresa}/auth/ja`, { headers: { Cookie: sesija } })).json();
    assert.deepEqual(ja.korisnik, { ime: "Ana", email: "ana@org.rs" });
  });

  it("druga prijava istog korisnika ne pravi novi nalog, a ime se ažurira", async () => {
    korisnikIzEntra = { oid: "oid-1", email: "ana@org.rs", ime: "Ana Anić" };
    const pre = t.baza.brojKorisnika();
    const r = await prijaviSe();
    assert.equal(t.baza.brojKorisnika(), pre);
    const sesija = prviKolacic(r, "sc_sesija");
    assert.equal((await (await post("/api/chat", { Cookie: sesija })).json()).ime, "Ana Anić");
  });

  it("povratak bez kolačića stanja ili sa pogrešnim kodom ne prijavljuje", async () => {
    const bez = await prijaviSe("kod-ok", false);
    assert.match(bez.headers.get("location")!, /greska=entra/);
    assert.equal(prviKolacic(bez, "sc_sesija"), "");
    const los = await prijaviSe("kod-los");
    assert.match(los.headers.get("location")!, /greska=entra/);
  });

  it("isto stanje ne može da se iskoristi dvaput", async () => {
    const start = await fetch(`${t.adresa}/auth/entra/prijava`, { redirect: "manual" });
    const stanje = new URL(start.headers.get("location")!).searchParams.get("state")!;
    const k = { Cookie: prviKolacic(start, "sc_entra_stanje") };
    await fetch(`${t.adresa}/auth/entra/povratak?code=kod-ok&state=${stanje}`, { redirect: "manual", headers: k });
    const drugi = await fetch(`${t.adresa}/auth/entra/povratak?code=kod-ok&state=${stanje}`, { redirect: "manual", headers: k });
    assert.match(drugi.headers.get("location")!, /greska=entra/);
  });

  it("odjava briše sesiju; odjava sa drugog sajta se odbija (CSRF)", async () => {
    const sesija = prviKolacic(await prijaviSe(), "sc_sesija");
    assert.equal((await post("/auth/odjava", { Cookie: sesija, Origin: "https://napadac.example" })).status, 403);
    assert.equal((await post("/api/chat", { Cookie: sesija })).status, 200);
    const odjava = await post("/auth/odjava", { Cookie: sesija });
    assert.match(odjava.headers.get("set-cookie") ?? "", /Max-Age=0/);
    assert.equal((await post("/api/chat", { Cookie: sesija })).status, 401);
  });
});

describe("bez Entra podešavanja", () => {
  let t: Awaited<ReturnType<typeof pokreni>>;
  before(async () => (t = await pokreni(null)));
  after(() => t.server.close());

  it("prijava nije moguća i chat ostaje zaključan", async () => {
    assert.equal((await fetch(`${t.adresa}/auth/entra/prijava`, { redirect: "manual" })).status, 503);
    assert.deepEqual(await (await fetch(`${t.adresa}/auth/ja`)).json(), { korisnik: null, entra: false });
    assert.equal((await fetch(`${t.adresa}/api/chat`, { method: "POST" })).status, 401);
  });
});
