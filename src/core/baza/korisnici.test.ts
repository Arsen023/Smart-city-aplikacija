import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { GreskaBaze, type IzvrsiUpit } from "./index.js";
import { napraviBazuKorisnika, SQL_KORISNICI, srediPodatke, uKorisnika } from "./korisnici.js";

const OID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const HES = "a".repeat(64);
const SADA = new Date("2026-11-30T10:00:00Z");

const redKorisnika = { id: ID, email: "sara@dunavnet.eu", ime: "Sara Živanović", entra_oid: OID };

/** Lažna baza: pamti pozive, vraća redove po upitu ili baca zadatu grešku. */
function lazna(redovi: Partial<Record<keyof typeof SQL_KORISNICI, unknown[]>> = {}, greska?: unknown) {
  const pozivi: { sql: string; parametri?: unknown[] }[] = [];
  const izvrsi: IzvrsiUpit = async (sql, parametri) => {
    pozivi.push({ sql, parametri });
    if (greska) throw greska;
    const kljuc = (Object.keys(SQL_KORISNICI) as (keyof typeof SQL_KORISNICI)[]).find((k) => SQL_KORISNICI[k] === sql);
    return { rows: (kljuc && redovi[kljuc]) ?? [] };
  };
  return { baza: napraviBazuKorisnika(izvrsi), pozivi };
}

const pgGreska = (code: string) => Object.assign(new Error(code), { code });

describe("korisnici – pretvaranje i provera podataka", () => {
  test("email malim slovima i bez razmaka; bez imena → email", () => {
    assert.deepEqual(srediPodatke({ email: "  Sara@DunavNET.eu ", ime: " Sara " }), { email: "sara@dunavnet.eu", ime: "Sara" });
    assert.equal(srediPodatke({ email: "sara@dunavnet.eu", ime: "  " }).ime, "sara@dunavnet.eu");
    assert.throws(() => srediPodatke({ email: "bez-majmuna", ime: "S" }), RangeError);
  });

  test("red iz baze → Korisnik; neispravan red → GreskaBaze neispravan_red", () => {
    assert.deepEqual(uKorisnika(redKorisnika), { id: ID, email: "sara@dunavnet.eu", ime: "Sara Živanović", entraOid: OID });
    assert.throws(
      () => uKorisnika({ ...redKorisnika, id: "x" }),
      (e: unknown) => e instanceof GreskaBaze && e.kod === "neispravan_red",
    );
  });
});

describe("korisnici – nalozi", () => {
  test("nadjiPoEntraOid: nema → null; neispravan oid → null bez upita", async () => {
    const { baza, pozivi } = lazna();
    assert.equal(await baza.nadjiPoEntraOid(OID), null);
    assert.equal(await baza.nadjiPoEntraOid("' OR 1=1 --"), null);
    assert.equal(pozivi.length, 1);
  });

  test("nadjiPoEntraOid: oid velikim slovima se nađe (Entra ga šalje malim, ali za svaki slučaj)", async () => {
    const { baza, pozivi } = lazna({ poEntraOid: [redKorisnika] });
    assert.equal((await baza.nadjiPoEntraOid(OID.toUpperCase()))?.id, ID);
    assert.deepEqual(pozivi[0]?.parametri, [OID]);
  });

  test("napraviKorisnika: parametri $1 oid, $2 email, $3 ime", async () => {
    const { baza, pozivi } = lazna({ napraviKorisnika: [redKorisnika] });
    const k = await baza.napraviKorisnika({ entraOid: OID, email: "Sara@DunavNET.eu", ime: "Sara Živanović" });
    assert.equal(k.id, ID);
    assert.deepEqual(pozivi[0]?.parametri, [OID, "sara@dunavnet.eu", "Sara Živanović"]);
  });

  test("napraviKorisnika: nalog ili email već postoji (23505) → GreskaBaze zauzeto", async () => {
    const { baza } = lazna({}, pgGreska("23505"));
    await assert.rejects(
      baza.napraviKorisnika({ entraOid: OID, email: "a@b.c", ime: "A" }),
      (e: unknown) => e instanceof GreskaBaze && e.kod === "zauzeto",
    );
  });

  test("napraviKorisnika: neispravan oid se odbija pre upita", async () => {
    const { baza, pozivi } = lazna();
    await assert.rejects(baza.napraviKorisnika({ entraOid: "", email: "a@b.c", ime: "A" }), RangeError);
    assert.equal(pozivi.length, 0);
  });

  test("zabeleziPrijavu: parametri $1 id, $2 email, $3 ime, $4 vreme", async () => {
    const { baza, pozivi } = lazna();
    await baza.zabeleziPrijavu(ID, { email: "Novi@DunavNET.eu", ime: "Sara Ž." }, SADA);
    assert.deepEqual(pozivi[0]?.parametri, [ID, "novi@dunavnet.eu", "Sara Ž.", SADA]);
  });

  test("baza ne radi → GreskaBaze nedostupna", async () => {
    const { baza } = lazna({}, new Error("ECONNREFUSED"));
    await assert.rejects(baza.nadjiPoEntraOid(OID), (e: unknown) => e instanceof GreskaBaze && e.kod === "nedostupna");
  });
});

describe("korisnici – sesije", () => {
  test("napraviSesiju: parametri $1 heš, $2 korisnik, $3 rok", async () => {
    const { baza, pozivi } = lazna();
    const rok = new Date("2026-12-07T10:00:00Z");
    await baza.napraviSesiju(ID, HES, rok);
    assert.deepEqual(pozivi[0]?.parametri, [HES, ID, rok]);
  });

  test("napraviSesiju: token koji nije heš, loš id ili datum → RangeError bez upita", async () => {
    const { baza, pozivi } = lazna();
    await assert.rejects(baza.napraviSesiju(ID, "obican-token", SADA), RangeError);
    await assert.rejects(baza.napraviSesiju(ID, HES.toUpperCase(), SADA), RangeError);
    await assert.rejects(baza.napraviSesiju("x", HES, SADA), RangeError);
    await assert.rejects(baza.napraviSesiju(ID, HES, new Date("nije datum")), RangeError);
    assert.equal(pozivi.length, 0);
  });

  test("nadjiSesiju: važeća → korisnik; nema ili istekla → null; „sada“ ide kao $2", async () => {
    const nadjena = lazna({ nadjiSesiju: [redKorisnika] });
    assert.equal((await nadjena.baza.nadjiSesiju(HES, SADA))?.email, "sara@dunavnet.eu");
    assert.deepEqual(nadjena.pozivi[0]?.parametri, [HES, SADA]);
    assert.equal(await lazna().baza.nadjiSesiju(HES, SADA), null);
    assert.match(SQL_KORISNICI.nadjiSesiju, /istice > \$2/);
  });

  test("nadjiSesiju i obrisiSesiju: smeće umesto heša → bez upita", async () => {
    const { baza, pozivi } = lazna();
    assert.equal(await baza.nadjiSesiju("", SADA), null);
    assert.equal(await baza.nadjiSesiju("<script>", SADA), null);
    await baza.obrisiSesiju("x");
    assert.equal(pozivi.length, 0);
  });

  test("obrisiSesiju briše po hešu", async () => {
    const { baza, pozivi } = lazna();
    await baza.obrisiSesiju(HES);
    assert.deepEqual(pozivi[0]?.parametri, [HES]);
  });

  test("obrisiIstekleSesije vraća broj obrisanih", async () => {
    assert.equal(await lazna({ obrisiIstekle: [{ broj: 3 }] }).baza.obrisiIstekleSesije(SADA), 3);
    assert.equal(await lazna().baza.obrisiIstekleSesije(SADA), 0);
  });
});
