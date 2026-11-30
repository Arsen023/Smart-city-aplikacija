import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { PODRAZUMEVANI_MODEL_GEMINI, PODRAZUMEVANI_MODEL_GROQ, provajderLlm } from "./llm-provajder.js";

describe("izbor LLM provajdera", () => {
  test("bez LLM_PROVAJDER → Gemini", () => {
    const p = provajderLlm({ GEMINI_API_KEY: "g", GROQ_API_KEY: "k" });
    assert.equal(p.ime, "gemini");
    assert.equal(p.kljuc, "g");
    assert.equal(provajderLlm({ LLM_PROVAJDER: "" }).ime, "gemini");
  });

  test("LLM_PROVAJDER=groq → Groq kao rezerva (isti modeli po ulozi kao ranije)", () => {
    const p = provajderLlm({ LLM_PROVAJDER: "groq", GROQ_API_KEY: "k", GROQ_MODEL: "m1", GROQ_CHAT_MODEL: "", GROQ_COPILOT_MODEL: "m3" });
    assert.equal(p.ime, "groq");
    assert.equal(p.baseUrl, "https://api.groq.com/openai/v1");
    assert.equal(p.kljuc, "k");
    assert.equal(p.model("savet"), "m1");
    assert.equal(p.model("chat"), "m1"); // prazan GROQ_CHAT_MODEL = nije postavljen
    assert.equal(p.model("a2ui"), PODRAZUMEVANI_MODEL_GROQ);
    assert.equal(p.model("copilot"), "m3");
    assert.equal(p.iskljuciParalelneAlate, true);
  });

  test("LLM_PROVAJDER=gemini → Gemini adresa, ključ i model, manje razmišljanja", () => {
    const p = provajderLlm({ LLM_PROVAJDER: "Gemini", GEMINI_API_KEY: "g", GROQ_API_KEY: "k" });
    assert.equal(p.ime, "gemini");
    assert.equal(p.baseUrl, "https://generativelanguage.googleapis.com/v1beta/openai");
    assert.equal(p.kljuc, "g");
    assert.equal(p.imeKljuca, "GEMINI_API_KEY");
    assert.equal(p.model("chat"), PODRAZUMEVANI_MODEL_GEMINI);
    assert.deepEqual(p.dodatnaPolja, { reasoning_effort: "low" });
    assert.equal(p.iskljuciParalelneAlate, false);
    assert.equal(provajderLlm({ LLM_PROVAJDER: "gemini", GEMINI_MODEL: "gemini-x" }).model("savet"), "gemini-x");
  });

  test("nepoznat provajder → jasna greška", () => {
    assert.throws(() => provajderLlm({ LLM_PROVAJDER: "minimax" }), /gemini.*groq/);
  });
});
