import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { korisnikIzClaims, PODRAZUMEVANI_POVRATAK, procitajPodesavanjaEntra } from "./entra.js";

const TENANT = "11111111-2222-3333-4444-555555555555";
const KLIJENT = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

describe("Entra podešavanja", () => {
  it("bez ENTRA_* nema prijave; sa njima podrazumevani povratak", () => {
    assert.equal(procitajPodesavanjaEntra({}), null);
    assert.deepEqual(
      procitajPodesavanjaEntra({ ENTRA_TENANT_ID: TENANT, ENTRA_CLIENT_ID: KLIJENT, ENTRA_CLIENT_SECRET: "tajna" }),
      { tenantId: TENANT, clientId: KLIJENT, clientSecret: "tajna", redirectUri: PODRAZUMEVANI_POVRATAK },
    );
  });

  it("„common“/„organizations“ se odbijaju – samo jedna organizacija", () => {
    for (const t of ["common", "organizations", "consumers"]) {
      assert.throws(() => procitajPodesavanjaEntra({ ENTRA_TENANT_ID: t, ENTRA_CLIENT_ID: KLIJENT, ENTRA_CLIENT_SECRET: "x" }), /jedne organizacije/);
    }
  });
});

describe("podaci iz ID tokena", () => {
  it("korisnik naše organizacije", () => {
    assert.deepEqual(korisnikIzClaims({ tid: TENANT, oid: "o1", preferred_username: "ana@org.rs", name: "Ana" }, TENANT), {
      oid: "o1",
      email: "ana@org.rs",
      ime: "Ana",
    });
  });

  it("token druge organizacije, bez oid ili bez emaila se odbija", () => {
    assert.throws(() => korisnikIzClaims({ tid: "drugi", oid: "o1", email: "a@b.rs" }, TENANT), /organizacije/);
    assert.throws(() => korisnikIzClaims({ tid: TENANT, email: "a@b.rs" }, TENANT), /oid/);
    assert.throws(() => korisnikIzClaims({ tid: TENANT, oid: "o1" }, TENANT), /email/);
  });
});
