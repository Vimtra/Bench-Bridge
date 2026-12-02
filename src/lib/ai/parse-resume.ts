import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { GoogleGenAI } from "@google/genai";
import mammoth from "mammoth";
import { z } from "zod";
import { aiConfig } from "@/lib/env";
import { ParsedResumeSchema, RESUME_PROMPT, type ParsedResume } from "./resume-schema";

export type ResumeFile = { bytes: Buffer; mimeType: string; filename: string };
export type ParseResult = { ok: true; data: ParsedResume } | { ok: false; error: string };

export const PDF_MIME = "application/pdf";
export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const ALLOWED_RESUME_TYPES = [PDF_MIME, DOCX_MIME] as const;
// 4 MB: Vercel rejects request bodies over 4.5 MB (the upload goes through a server action).
export const MAX_RESUME_BYTES = 4 * 1024 * 1024;

/** PDFs are sent to the model as documents; DOCX is converted to plain text first. */
async function toModelInput(file: ResumeFile): Promise<{ pdfBase64?: string; text?: string }> {
  if (file.mimeType === PDF_MIME) return { pdfBase64: file.bytes.toString("base64") };
  if (file.mimeType === DOCX_MIME) {
    const { value } = await mammoth.extractRawText({ buffer: file.bytes });
    return { text: value };
  }
  throw new Error(`Unsupported resume type: ${file.mimeType}`);
}

async function parseWithGemini(apiKey: string, file: ResumeFile): Promise<ParsedResume> {
  // v1beta: the "-latest" model aliases and JSON-schema output are served there.
  const ai = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
  const input = await toModelInput(file);
  const parts = input.pdfBase64
    ? [{ inlineData: { mimeType: PDF_MIME, data: input.pdfBase64 } }, { text: "Extract the resume fields." }]
    : [{ text: `Resume text:\n\n${input.text}\n\nExtract the resume fields.` }];

  const request = {
    contents: [{ role: "user", parts }],
    config: {
      systemInstruction: RESUME_PROMPT,
      responseMimeType: "application/json",
      responseJsonSchema: z.toJSONSchema(ParsedResumeSchema),
      temperature: 0,
    },
  };

  // Gemini returns 503/429 under load: retry once, then try a fallback model.
  const models = [...new Set([process.env.GEMINI_MODEL || "gemini-flash-latest", "gemini-2.5-flash"])];
  let lastError: unknown;
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ai.models.generateContent({ model, ...request });
        const text = response.text;
        if (!text) throw new Error("Gemini returned no content");
        return ParsedResumeSchema.parse(JSON.parse(text));
      } catch (e) {
        lastError = e;
        const status = (e as { status?: number }).status;
        if (status !== 503 && status !== 429 && status !== 500) throw e;
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

async function parseWithClaude(apiKey: string, file: ResumeFile): Promise<ParsedResume> {
  const client = new Anthropic({ apiKey });
  const input = await toModelInput(file);
  const content: Anthropic.Beta.BetaContentBlockParam[] = input.pdfBase64
    ? [
        { type: "document", source: { type: "base64", media_type: PDF_MIME, data: input.pdfBase64 } },
        { type: "text", text: "Extract the resume fields." },
      ]
    : [{ type: "text", text: `Resume text:\n\n${input.text}\n\nExtract the resume fields.` }];

  const response = await client.beta.messages.parse({
    model: process.env.CLAUDE_MODEL || "claude-opus-5-5",
    max_tokens: 16000,
    system: RESUME_PROMPT,
    messages: [{ role: "user", content }],
    output_config: { effort: "low", format: betaZodOutputFormat(ParsedResumeSchema) },
    // Server-side fallback: if the model declines, the API retries on a fallback model.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
  });

  if (response.stop_reason === "refusal") throw new Error("The model declined to parse this resume");
  if (!response.parsed_output) throw new Error("Claude returned no structured output");
  return response.parsed_output;
}

/** "JORDAN" / "jordan" → "Jordan"; mixed case (e.g. "McDonald") is kept as written. */
function tidyName(name: string | null): string | null {
  if (!name) return name;
  const t = name.trim();
  if (t !== t.toUpperCase() && t !== t.toLowerCase()) return t;
  return t.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase());
}

/**
 * Extract profile fields from a resume. Never throws: on failure (no key, bad file,
 * API error) returns { ok: false } so the user can fill the form by hand.
 */
export async function parseResume(file: ResumeFile): Promise<ParseResult> {
  const { provider, apiKey } = aiConfig();
  if (!apiKey) {
    return {
      ok: false,
      error: `AI parsing isn't set up (${provider === "gemini" ? "GEMINI_API_KEY" : "ANTHROPIC_API_KEY"} is empty). Please fill the form manually.`,
    };
  }
  try {
    const data = provider === "claude" ? await parseWithClaude(apiKey, file) : await parseWithGemini(apiKey, file);
    return {
      ok: true,
      data: {
        ...data,
        first_name: tidyName(data.first_name),
        last_name: tidyName(data.last_name),
        skills: data.skills.slice(0, 30),
      },
    };
  } catch (e) {
    console.error(`resume parsing (${provider}) failed:`, e instanceof Error ? e.message : e);
    return { ok: false, error: "Couldn't read this resume automatically. Please fill the form manually." };
  }
}

/** Validate an uploaded resume File from a form. */
export async function readResumeUpload(value: FormDataEntryValue | null): Promise<ResumeFile | { error: string } | null> {
  if (!value || typeof value === "string" || value.size === 0) return null;
  if (value.size > MAX_RESUME_BYTES) return { error: "Resume must be 4 MB or smaller." };
  const name = value.name.toLowerCase();
  const mimeType = name.endsWith(".pdf") ? PDF_MIME : name.endsWith(".docx") ? DOCX_MIME : value.type;
  if (!(ALLOWED_RESUME_TYPES as readonly string[]).includes(mimeType))
    return { error: "Resume must be a PDF or Word (.docx) file." };
  const bytes = Buffer.from(await value.arrayBuffer());
  // Basic signature check so a renamed file isn't trusted blindly.
  const isPdf = bytes.subarray(0, 4).toString() === "%PDF";
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b; // DOCX is a zip
  if ((mimeType === PDF_MIME && !isPdf) || (mimeType === DOCX_MIME && !isZip))
    return { error: "That file doesn't look like a valid PDF or DOCX." };
  return { bytes, mimeType, filename: value.name };
}
