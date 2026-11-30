/**
 * Izbor LLM provajdera (Google Gemini ili Groq) iz okruženja. Oba imaju OpenAI-kompatibilan
 * `chat/completions`, pa se menjaju samo adresa, ključ, model i nekoliko polja zahteva.
 * Čista funkcija: okruženje dobija kao parametar (koriste je K3 savet, chat A i CopilotKit B).
 *
 *   LLM_PROVAJDER = gemini | groq   (podrazumevano gemini; groq je rezerva)
 *   gemini: GEMINI_API_KEY, GEMINI_MODEL (isti model za sve uloge)
 *   groq:   GROQ_API_KEY, GROQ_MODEL, GROQ_CHAT_MODEL, GROQ_A2UI_MODEL, GROQ_COPILOT_MODEL
 */

export type ImeProvajdera = "groq" | "gemini";
/** Gde se model koristi: K3 savet, chat (verzija A), A2UI ekran u chatu, CopilotKit (verzija B). */
export type UlogaModela = "savet" | "chat" | "a2ui" | "copilot";

export interface ProvajderLlm {
  ime: ImeProvajdera;
  /** Za poruke u logu: „Groq“, „Gemini“. */
  naziv: string;
  /** Osnovna adresa, bez /chat/completions. */
  baseUrl: string;
  /** Ime promenljive za ključ (za poruku o grešci – nikad sam ključ). */
  imeKljuca: string;
  kljuc: string | undefined;
  model(uloga: UlogaModela): string;
  /** Dodatna polja u telu zahteva (Gemini: manje „razmišljanja“ = brže i manje tokena). */
  dodatnaPolja: Record<string, unknown>;
  /** Groq traži `parallel_tool_calls: false` (gpt-oss); Gemini to polje ne treba. */
  iskljuciParalelneAlate: boolean;
}

export const PODRAZUMEVANI_MODEL_GROQ = "openai/gpt-oss-120b";
// 30.11.2026: gemini-3.8-flash i gemini-4-hydrogen su često vraćali 503 (preopterećeni);
// gemini-3.1-flash-lite je odgovarao za ~1 s. Drugi model: GEMINI_MODEL u .env.
export const PODRAZUMEVANI_MODEL_GEMINI = "gemini-3.1-flash-lite";

type Okruzenje = Readonly<Record<string, string | undefined>>;

// `||` a ne `??`: prazna vrednost u .env (npr. "GEMINI_MODEL=") znači „nije postavljeno“
const vrednost = (v: string | undefined) => v?.trim() || undefined;

export function provajderLlm(env: Okruzenje): ProvajderLlm {
  const ime = (vrednost(env.LLM_PROVAJDER) ?? "gemini").toLowerCase();

  if (ime === "gemini") {
    const model = vrednost(env.GEMINI_MODEL) ?? PODRAZUMEVANI_MODEL_GEMINI;
    return {
      ime: "gemini",
      naziv: "Gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      imeKljuca: "GEMINI_API_KEY",
      kljuc: vrednost(env.GEMINI_API_KEY),
      model: () => model,
      dodatnaPolja: { reasoning_effort: "low" },
      iskljuciParalelneAlate: false,
    };
  }
  if (ime !== "groq") throw new Error(`LLM_PROVAJDER mora biti „gemini“ ili „groq“, a ne „${ime}“`);

  const osnovni = vrednost(env.GROQ_MODEL) ?? PODRAZUMEVANI_MODEL_GROQ;
  const modeli: Record<UlogaModela, string> = {
    savet: osnovni,
    chat: vrednost(env.GROQ_CHAT_MODEL) ?? osnovni,
    a2ui: vrednost(env.GROQ_A2UI_MODEL) ?? PODRAZUMEVANI_MODEL_GROQ,
    copilot: vrednost(env.GROQ_COPILOT_MODEL) ?? PODRAZUMEVANI_MODEL_GROQ,
  };
  return {
    ime: "groq",
    naziv: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    imeKljuca: "GROQ_API_KEY",
    kljuc: vrednost(env.GROQ_API_KEY),
    model: (uloga) => modeli[uloga],
    dodatnaPolja: {},
    iskljuciParalelneAlate: true,
  };
}
