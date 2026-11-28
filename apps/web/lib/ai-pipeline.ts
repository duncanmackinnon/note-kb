import { gateway, generateText, Output, experimental_transcribe as transcribe } from "ai";
import { z } from "zod";

export type RawSegmentDraft = {
  speakerKey: string;
  speakerLabel: string;
  startMs: number;
  endMs: number;
  text: string;
  confidence: number;
  overlapped?: boolean;
};

export function hasAiGatewayAuth(): boolean {
  return Boolean(
    process.env.AI_GATEWAY_API_KEY?.trim() || process.env.VERCEL_OIDC_TOKEN?.trim(),
  );
}

const aiSynthesisSchema = z.object({
  overview: z.string(),
  learningObjectives: z.array(z.string()).max(5),
  summary: z.array(z.string()).max(6),
  concepts: z.array(
    z.object({
      label: z.string(),
      kind: z.enum(["concept", "definition", "formula", "theorem", "procedure", "misconception", "learning_objective"]),
      description: z.string(),
      segmentIndex: z.number().int().nonnegative(),
    }),
  ).max(8),
  edges: z.array(
    z.object({
      sourceLabel: z.string(),
      targetLabel: z.string(),
      kind: z.enum(["PREREQUISITE_OF", "PART_OF", "EXAMPLE_OF", "DERIVED_FROM", "CAUSES", "CONTRASTS_WITH", "APPLIES_TO"]),
    }),
  ).max(10),
  definitions: z.array(
    z.object({
      term: z.string(),
      definition: z.string(),
      segmentIndex: z.number().int().nonnegative(),
    }),
  ).max(6),
  warnings: z.array(
    z.object({
      title: z.string(),
      body: z.string(),
      segmentIndex: z.number().int().nonnegative(),
    }),
  ).max(4),
  examCues: z.array(
    z.object({
      body: z.string(),
      explicit: z.boolean(),
      segmentIndex: z.number().int().nonnegative(),
    }),
  ).max(4),
  flashcards: z.array(
    z.object({
      conceptLabel: z.string(),
      kind: z.enum(["atomic", "explanation", "formula", "error_correction"]),
      front: z.string(),
      back: z.string(),
      segmentIndex: z.number().int().nonnegative(),
    }),
  ).max(8),
});

export type AiLectureSynthesis = z.infer<typeof aiSynthesisSchema>;

async function tryOpenAiWhisperBytes(params: {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
}): Promise<RawSegmentDraft[] | null> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;

  try {
    const form = new FormData();
    const bufferCopy = new Uint8Array(params.bytes);
    form.append(
      "file",
      new Blob([bufferCopy], { type: params.mimeType || "audio/webm" }),
      params.fileName,
    );
    form.append("model", "whisper-1");
    form.append("response_format", "verbose_json");

    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as {
      segments?: Array<{ start: number; end: number; text: string; avg_logprob?: number }>;
      text?: string;
    };

    if (payload.segments && payload.segments.length > 0) {
      const cleaned = payload.segments
        .filter((seg) => seg.text.trim().length > 0)
        .map((seg) => ({
          speakerKey: "SPEAKER_1",
          speakerLabel: "Instructor",
          startMs: Math.max(0, Math.round(seg.start * 1000)),
          endMs: Math.max(Math.round(seg.start * 1000) + 500, Math.round(seg.end * 1000)),
          text: seg.text.trim(),
          confidence:
            typeof seg.avg_logprob === "number"
              ? Math.max(0.35, Math.min(0.99, Math.exp(seg.avg_logprob)))
              : 0.9,
        }));
      if (cleaned.length > 0) return cleaned;
    }

    if (payload.text?.trim()) {
      return [
        {
          speakerKey: "SPEAKER_1",
          speakerLabel: "Instructor",
          startMs: 0,
          endMs: 15_000,
          text: payload.text.trim(),
          confidence: 0.9,
        },
      ];
    }
    return null;
  } catch {
    return null;
  }
}

async function tryGeminiDirectAudioTranscription(params: {
  bytes: Uint8Array;
  mimeType: string;
}): Promise<RawSegmentDraft[] | null> {
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
  if (!apiKey || params.bytes.byteLength > 15 * 1024 * 1024) return null;

  try {
    const base64Audio = Buffer.from(params.bytes).toString("base64");
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: "Transcribe this lecture audio verbatim. Prefix each turn with [MM:SS] Speaker: text on its own line. Mark truly unintelligible words as [inaudible].",
                },
                {
                  inline_data: {
                    mime_type: params.mimeType || "audio/webm",
                    data: base64Audio,
                  },
                },
              ],
            },
          ],
        }),
      },
    );
    if (!response.ok) return null;
    const json = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("\n").trim();
    if (!text) return null;
    return [
      {
        speakerKey: "SPEAKER_1",
        speakerLabel: "Instructor",
        startMs: 0,
        endMs: 15_000,
        text,
        confidence: 0.88,
      },
    ];
  } catch {
    return null;
  }
}

export async function transcribeAudioAssetBytes(params: {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
}): Promise<{ segments: RawSegmentDraft[] | null; textOverride: string | null }> {
  const whisper = await tryOpenAiWhisperBytes(params);
  if (whisper && whisper.length > 0) {
    return { segments: whisper, textOverride: null };
  }

  if (hasAiGatewayAuth()) {
    try {
      const result = await transcribe({
        model: gateway.transcriptionModel("openai/whisper-1"),
        audio: params.bytes,
      });
      if (result.segments && result.segments.length > 0) {
        return {
          segments: result.segments
            .filter((s) => s.text.trim().length > 0)
            .map((s) => ({
              speakerKey: "SPEAKER_1",
              speakerLabel: "Instructor",
              startMs: Math.max(0, Math.round(s.startSecond * 1000)),
              endMs: Math.max(
                Math.round(s.startSecond * 1000) + 500,
                Math.round(s.endSecond * 1000),
              ),
              text: s.text.trim(),
              confidence: 0.9,
            })),
          textOverride: null,
        };
      }
      if (result.text.trim()) {
        return { segments: null, textOverride: result.text.trim() };
      }
    } catch {
      // Fall through cleanly if AI Gateway credits or transcription endpoint are unavailable
    }
  }

  const gemini = await tryGeminiDirectAudioTranscription({
    bytes: params.bytes,
    mimeType: params.mimeType,
  });
  if (gemini && gemini.length > 0) {
    return { segments: null, textOverride: gemini.map((g) => g.text).join("\n") };
  }

  return { segments: null, textOverride: null };
}

export async function synthesizeLectureWithAi(params: {
  lectureTitle: string;
  segments: Array<{ index: number; speakerLabel: string; startLabel: string; text: string }>;
}): Promise<AiLectureSynthesis | null> {
  if (!hasAiGatewayAuth() || params.segments.length === 0) return null;

  try {
    const transcriptExcerpt = params.segments
      .slice(0, 60)
      .map((s) => `[#${s.index} ${s.startLabel}] ${s.speakerLabel}: ${s.text}`)
      .join("\n");

    const { output } = await generateText({
      model: "google/gemini-2.5-flash",
      providerOptions: {
        gateway: {
          models: ["openai/gpt-5.4-mini"],
        },
      },
      output: Output.object({ schema: aiSynthesisSchema }),
      system:
        "You synthesize structured academic lecture notes strictly grounded in the provided transcript segments. Never use em dash characters. Never invent facts outside the transcript.",
      prompt: `Lecture title: ${params.lectureTitle}\n\nTranscript turns:\n${transcriptExcerpt}`,
    });
    return output;
  } catch {
    return null;
  }
}

export async function synthesizeGroundedAnswerWithAi(params: {
  question: string;
  mode: string;
  evidenceLines: string[];
}): Promise<string | null> {
  if (!hasAiGatewayAuth() || params.evidenceLines.length === 0) return null;

  try {
    const { text } = await generateText({
      model: "google/gemini-2.5-flash",
      providerOptions: {
        gateway: {
          models: ["openai/gpt-5.4-mini"],
        },
      },
      system:
        "Answer the student's question strictly using ONLY the provided evidence lines. Cite timestamps like [1:04] inline. Never claim semantic reconstructions as verbatim quotes. Never use em dash characters.",
      prompt: `Query mode: ${params.mode}\nQuestion: ${params.question}\n\nEvidence:\n${params.evidenceLines.join("\n")}`,
    });
    const cleaned = text.replace(/\u2014/g, ", ").trim();
    return cleaned || null;
  } catch {
    return null;
  }
}
