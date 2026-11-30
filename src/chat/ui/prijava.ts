/**
 * Prijava u chat panelu: dok korisnik nije prijavljen (Microsoft Entra), umesto chata se prikazuje
 * dugme „Prijavi se preko Microsoft-a“; posle prijave u zaglavlju su ime i „Odjavi se“.
 * Stanje dolazi sa servera (/auth/ja) – stranica ne zna ništa o tokenima (httpOnly kolačić).
 */

export interface StanjePrijave {
  korisnik: { ime: string; email: string } | null;
  /** Da li je prijava preko Microsoft-a podešena na serveru. */
  entra: boolean;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function prikazi(stanje: StanjePrijave, greska: string | null) {
  const panel = $("chat");
  const prijavljen = stanje.korisnik !== null;
  panel.classList.toggle("nije-prijavljen", !prijavljen);
  $("prijava").hidden = prijavljen;
  $("chat-korisnik").hidden = !prijavljen;
  $<HTMLAnchorElement>("prijava-microsoft").hidden = !stanje.entra;
  $("prijava-nije-podeseno").hidden = stanje.entra;
  const g = $("prijava-greska");
  g.hidden = !greska;
  g.textContent = greska ?? "";
  if (stanje.korisnik) {
    $("korisnik-ime").textContent = stanje.korisnik.ime;
    $("korisnik-ime").title = stanje.korisnik.email;
  }
}

async function procitajStanje(): Promise<StanjePrijave> {
  try {
    const r = await fetch("/auth/ja", { credentials: "same-origin" });
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()) as StanjePrijave;
  } catch {
    return { korisnik: null, entra: false };
  }
}

/**
 * Proverava prijavu i podešava panel. `?greska=entra` (povratak sa neuspele prijave) prikazuje poruku.
 * Vraća funkciju kojom chat javlja da je server odgovorio 401 (sesija istekla).
 */
export async function pokreniPrijavu(): Promise<{ stanje: StanjePrijave; sesijaIstekla: () => void }> {
  const parametri = new URLSearchParams(location.search);
  const greska = parametri.get("greska") === "entra" ? "Prijava preko Microsoft-a nije uspela. Pokušajte ponovo." : null;
  if (greska) {
    parametri.delete("greska");
    history.replaceState(null, "", `${location.pathname}${parametri.size ? `?${parametri}` : ""}`);
  }
  let stanje = await procitajStanje();
  prikazi(stanje, greska);

  $("odjava").addEventListener("click", async () => {
    await fetch("/auth/odjava", { method: "POST", credentials: "same-origin" }).catch(() => {});
    stanje = { ...stanje, korisnik: null };
    prikazi(stanje, null);
  });

  return {
    stanje,
    sesijaIstekla: () => {
      stanje = { ...stanje, korisnik: null };
      prikazi(stanje, "Sesija je istekla. Prijavite se ponovo.");
    },
  };
}
