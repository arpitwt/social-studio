import OpenAI from "openai";

let singletonClient: OpenAI | null = null;

export function getOpenAIClient(): OpenAI {
  if (singletonClient) {
    return singletonClient;
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("Missing OPENAI_API_KEY environment variable");
  }

  singletonClient = new OpenAI({ apiKey });
  return singletonClient;
}

export const DEFAULT_TEXT_MODEL = "gpt-4.1-mini";
export const DEFAULT_IMAGE_MODEL = "gpt-image-1";
export const FALLBACK_IMAGE_MODEL = "dall-e-3";


