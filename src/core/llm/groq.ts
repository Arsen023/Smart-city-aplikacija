/**
 * K3 – poziv LLM-a (Groq ili Gemini, OpenAI-kompatibilan chat completions; vidi src/zajednicko/llm-provajder.ts).
 * Ključ i model se čitaju iz promenljivih okruženja (NFR-04), nikad iz koda.
 *
 *   LLM_PROVAJDER – gemini (podrazumevano) ili groq
 *   GROQ_API_KEY / GEMINI_API_KEY – obavezno za izabranog provajdera
 *   GROQ_MODEL / GEMINI_MODEL     – opciono
 *
 * Napomena (17.11.2026): llama-3.3-70b-versatile nije dostupan sa našim ključem.
 * Isprobani i dostupni: openai/gpt-oss-120b, qwen/qwen3.8-27b.
 */
import { z } from "zod";
import { PODRAZUMEVANI_MODEL_GROQ, provajderLlm } from "../../zajednicko/llm-provajder.js";
import type { LlmPoziv } from "./tipovi.js";

export const PODRAZUMEVANI_MODEL = PODRAZUMEVANI_MODEL_GROQ;
/** Modeli koji „razmišljaju“ (gpt-oss) troše tokene pre JSON-a, pa 300 nije dovoljno. */
const MAX_TOKENA = 1024;
/** Ceo assess_air_quality mora biti ispod 5 s (NFR-03), pa LLM dobija najviše 4 s. */
export const LLM_TIMEOUT_MS = 4000;

const OdgovorSema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
});

export interface GroqOpcije {
  kljuc?: string;
  model?: string;
  timeoutMs?: number;
  /** Podrazumevano 1024; raspored ekrana (verzija B) traži više. */
  maxTokena?: number;
}

/**
 * Pravi funkciju za poziv LLM-a (ime je ostalo od Groq-a; provajder bira LLM_PROVAJDER).
 * Baca grešku ako ključ ne postoji, API ne odgovori ili istekne vreme.
 */
export function groqPoziv(opcije: GroqOpcije = {}): LlmPoziv {
  return async ({ sistem, korisnik }) => {
    const p = provajderLlm(process.env);
    // `||` a ne `??`: prazna vrednost u .env znači „nije postavljeno“
    const kljuc = opcije.kljuc || p.kljuc;
    if (!kljuc) throw new Error(`${p.imeKljuca} nije postavljen`);
    const model = opcije.model || p.model("savet");

    const odgovor = await fetch(`${p.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${kljuc}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: opcije.maxTokena ?? MAX_TOKENA,
        response_format: { type: "json_object" },
        ...p.dodatnaPolja,
        messages: [
          { role: "system", content: sistem },
          { role: "user", content: korisnik },
        ],
      }),
      signal: AbortSignal.timeout(opcije.timeoutMs ?? LLM_TIMEOUT_MS),
    });

    if (!odgovor.ok) {
      // Samo kod greške (npr. model_not_found, json_validate_failed) – bez sadržaja i ključa
      const kod = await odgovor
        .json()
        .then((t: { error?: { code?: string } }) => t.error?.code)
        .catch(() => undefined);
      throw new Error(`${p.naziv} je vratio HTTP ${odgovor.status}${kod ? ` (${kod})` : ""}`);
    }
    const telo = OdgovorSema.parse(await odgovor.json());
    return telo.choices[0].message.content;
  };
}
