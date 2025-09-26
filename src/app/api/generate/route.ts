import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getOpenAIClient, DEFAULT_IMAGE_MODEL, DEFAULT_TEXT_MODEL, FALLBACK_IMAGE_MODEL } from "@/lib/openai";

const RequestSchema = z.object({
  idea: z.string().min(3, "Idea must be at least 3 characters"),
  history: z
    .array(
      z.object({
        role: z.union([z.literal("user"), z.literal("assistant")]),
        text: z.string().optional().default(""),
      })
    )
    .optional()
    .default([]),
  generateImage: z.boolean().optional().default(true),
});

export async function POST(req: NextRequest) {
  try {
    const startedAt = Date.now();
    const json = await req.json();
    const parsed = RequestSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { idea, history, generateImage } = parsed.data;
    console.log("[/api/generate] Incoming request", { idea, historyCount: history.length, generateImage });

    const openai = getOpenAIClient();

    const t0 = Date.now();
    const textCompletion = await openai.chat.completions.create({
      model: DEFAULT_TEXT_MODEL,
      temperature: 0.7,
      messages: [
        {
          role: "system",
          content:
            "You are an AI assistant that creates engaging social media content. When given an idea or concept, craft a compelling post that works across all platforms.\n\nInclude an attention-grabbing opening, interesting content in the body, and conclude with 5-8 strategic hashtags.\n\nLimit your response to 120 words maximum.\n\nProvide only the final post text without any formatting or code blocks.",
        },
        ...history.map((m) => ({ role: m.role, content: m.text ?? "" })),
        { role: "user", content: `Idea: ${idea}` },
      ],
    });

    const postText = textCompletion.choices?.[0]?.message?.content?.trim() ?? "";
    console.log("[/api/generate] Text generated", {
      model: DEFAULT_TEXT_MODEL,
      ms: Date.now() - t0,
      chars: postText.length,
    });

    if (!generateImage) {
      const totalMs = Date.now() - startedAt;
      console.log("[/api/generate] Skipping image generation", { totalMs });
      return NextResponse.json({
        text: postText,
        imageBase64: null,
        imageMimeType: null,
      });
    }

    // Derive an image prompt from the conversation history and the generated post
    const historyAsText = history
      .map((m) => `${m.role === "user" ? "User" : "AI"}: ${m.text ?? ""}`)
      .join("\n");
    const historyExcerpt = historyAsText.slice(-1500); // last ~1500 chars for context
    const imagePrompt = `# Image Generation Task

## Context
Chat history (most recent):
${historyExcerpt}

## Current Request
User idea: ${idea}

## Generated Content
${postText}

## Visual Requirements
Create a high-quality, professional image that:
- Visually represents the core concept from the generated post
- Uses photorealistic or cinematic style
- Has balanced, aesthetically pleasing composition
- Is brand-safe and appropriate for social media
- Contains NO text, watermarks, logos, or overlays
- Focuses on the main subject/theme
- Uses vibrant but natural colors
- Has sharp focus and good lighting

## Style Guidelines
- Prefer: Professional photography, cinematic lighting, clean composition
- Avoid: Cartoon/anime styles, busy backgrounds, dark/unclear imagery
- Format: Square aspect ratio optimized for social media platforms`;

    const i0 = Date.now();
    let imageResponse;
    try {
      imageResponse = await openai.images.generate({
        model: DEFAULT_IMAGE_MODEL,
        prompt: imagePrompt,
        size: "1024x1024",
      });
    } catch (
      /* eslint-disable @typescript-eslint/no-unused-vars */
      err
    ) {
      console.warn("[/api/generate] Primary image model failed, trying fallback", {
        model: DEFAULT_IMAGE_MODEL,
        fallback: FALLBACK_IMAGE_MODEL,
      });
      imageResponse = await openai.images.generate({
        model: FALLBACK_IMAGE_MODEL,
        prompt: imagePrompt,
        size: "1024x1024",
      });
    }

    let b64 = imageResponse.data?.[0]?.b64_json as string | undefined;
    const url = imageResponse.data?.[0]?.url as string | undefined;
    let mimeType: string | undefined;
    console.log("[/api/generate] Image response received", {
      model: DEFAULT_IMAGE_MODEL,
      ms: Date.now() - i0,
      hasB64: Boolean(b64),
      hasUrl: Boolean(url),
    });

    if (!b64 && url) {
      try {
        const res = await fetch(url);
        const arr = await res.arrayBuffer();
        b64 = Buffer.from(arr).toString("base64");
        mimeType = res.headers.get("content-type") ?? undefined;
        console.log("[/api/generate] Converted image URL to base64", { bytes: (arr as ArrayBuffer).byteLength });
      } catch (e) {
        console.warn("[/api/generate] Failed to fetch image URL for base64 conversion", e);
      }
    }

    if (!b64) {
      return NextResponse.json({ error: "Failed to generate image" }, { status: 502 });
    }

    const totalMs = Date.now() - startedAt;
    console.log("[/api/generate] Success", { totalMs, textChars: postText.length, b64Length: b64.length, mimeType: mimeType ?? "image/png" });

    return NextResponse.json({
      text: postText,
      imageBase64: b64,
      imageMimeType: mimeType ?? "image/png",
    });
  } catch (error: unknown) {
    console.error("[/api/generate] Error", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}


