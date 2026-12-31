import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import {
  generateLocalId,
  type QuestionPaperQuestion,
  type QuestionPaperSection,
  type QuestionType,
} from "@/types/question-papers";

const ALLOWED_ROLES = [
  "teacher",
  "school_admin",
  "supervisor",
  "clerk",
] as const;

const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB per photo
const MAX_IMAGES = 4;

const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const VALID_QUESTION_TYPES = new Set<QuestionType>([
  "mcq",
  "short",
  "long",
  "fill_blank",
  "true_false",
]);

const GEMINI_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";

const EXTRACTION_PROMPT = `You are an expert Indian school exam paper OCR & structuring assistant.
Carefully read ALL pages/images of the attached question paper (which may be printed OR handwritten, in Hindi Devanagari, English, or bilingual Hindi+English).

Instructions:
1. Extract exam metadata:
   - "title": clean paper title (e.g. "Class 10 Science — Half Yearly Paper" or Hindi title if the paper is in Hindi)
   - "exam_name": exam type/name (e.g. "Unit Test", "Quarterly Exam", "Half Yearly Exam", "Annual Exam", "Pre-Board Exam", or exact printed name)
   - "duration_minutes": integer total duration in minutes (e.g. "3 Hours" -> 180, "1 Hr 30 Min" -> 90, default 180 if unclear)
   - "max_marks": total maximum marks number (e.g. 80, default sum of question marks if not printed)
   - "instructions": general exam instructions joined by newlines (cleanly formatted, fix broken OCR line wraps)
2. Organize EVERY question accurately into "sections":
   - Each section:
     - "sectionTitle": e.g. "Section A — Multiple Choice Questions" (or Hindi section heading preserved cleanly)
     - "sectionInstructions": optional section instruction string (or "")
     - "questions": array of question objects:
       - "type": one of "mcq" | "short" | "long" | "fill_blank" | "true_false"
       - "text": clean question text WITHOUT leading question numbers like "Q1." or "1." or "प्रश्न 1." — fix awkward PDF/line wraps, preserve exact Hindi Devanagari matras, punctuation, math symbols, and blanks ("_____").
       - "options": for "mcq" ONLY, array of exactly 4 strings [A, B, C, D] without leading "(a)" / "(क)" labels (use "" if fewer than 4 found). Omit or set [] for non-MCQ.
       - "orText": if the question has an "OR" / "अथवा" internal choice alternative, put the alternative question text here (clean, without leading "OR"/"अथवा"). Otherwise "".
       - "marks": numeric marks assigned to this question (use 0 if truly not specified; if section says "1 mark each" apply 1 to each question in that section).
3. Do NOT hallucinate extra questions or drop questions. Keep exact original order.
4. Return ONLY valid JSON matching this exact structure:
{
  "title": string,
  "exam_name": string,
  "duration_minutes": number,
  "max_marks": number,
  "instructions": string,
  "sections": [
    {
      "sectionTitle": string,
      "sectionInstructions": string,
      "questions": [
        {
          "type": "mcq" | "short" | "long" | "fill_blank" | "true_false",
          "text": string,
          "options": [string, string, string, string],
          "orText": string,
          "marks": number
        }
      ]
    }
  ]
}`;

interface RawExtractedQuestion {
  type?: unknown;
  text?: unknown;
  options?: unknown;
  orText?: unknown;
  or_text?: unknown;
  marks?: unknown;
}

interface RawExtractedSection {
  sectionTitle?: unknown;
  title?: unknown;
  sectionInstructions?: unknown;
  instructions?: unknown;
  questions?: unknown;
}

interface RawExtractedPayload {
  title?: unknown;
  exam_name?: unknown;
  duration_minutes?: unknown;
  max_marks?: unknown;
  instructions?: unknown;
  sections?: unknown;
}

function stripJsonFence(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return trimmed;
}

function cleanOptions(raw: unknown): [string, string, string, string] {
  const arr = Array.isArray(raw) ? raw : [];
  return [
    String(arr[0] ?? "").trim().slice(0, 500),
    String(arr[1] ?? "").trim().slice(0, 500),
    String(arr[2] ?? "").trim().slice(0, 500),
    String(arr[3] ?? "").trim().slice(0, 500),
  ];
}

function normalizeExtractedPaper(raw: RawExtractedPayload) {
  const rawSections = Array.isArray(raw.sections)
    ? (raw.sections as RawExtractedSection[])
    : [];

  let computedMarks = 0;

  const sections: QuestionPaperSection[] = rawSections
    .slice(0, 20)
    .map((sec, si) => {
      const secTitle = String(sec.sectionTitle ?? sec.title ?? "")
        .trim()
        .slice(0, 200);
      const secInstr = String(
        sec.sectionInstructions ?? sec.instructions ?? ""
      )
        .trim()
        .slice(0, 600);
      const rawQs = Array.isArray(sec.questions)
        ? (sec.questions as RawExtractedQuestion[])
        : [];

      const questions: QuestionPaperQuestion[] = rawQs
        .slice(0, 100)
        .map((q) => {
          const rawType = String(q.type ?? "short")
            .trim()
            .toLowerCase() as QuestionType;
          const type: QuestionType = VALID_QUESTION_TYPES.has(rawType)
            ? rawType
            : "short";
          const text = String(q.text ?? "").trim().slice(0, 4000);
          const numMarks = Number(q.marks ?? 0);
          const marks =
            Number.isFinite(numMarks) && numMarks >= 0 && numMarks <= 500
              ? Math.round(numMarks * 100) / 100
              : 0;
          computedMarks += marks;

          const orText = String(q.orText ?? q.or_text ?? "")
            .trim()
            .slice(0, 4000);

          const item: QuestionPaperQuestion = {
            id: generateLocalId("q"),
            type,
            text,
            marks,
          };

          if (type === "mcq") {
            item.options = cleanOptions(q.options);
          }
          if (orText) {
            item.or_text = orText;
          }
          return item;
        })
        .filter((q) => q.text.length > 0 || (q.or_text && q.or_text.length > 0));

      return {
        id: generateLocalId(`sec${si + 1}`),
        title: secTitle || `Section ${String.fromCharCode(65 + (si % 26))}`,
        ...(secInstr ? { instructions: secInstr } : {}),
        questions,
      };
    })
    .filter((s) => s.questions.length > 0);

  const rawDuration = Math.round(Number(raw.duration_minutes ?? 180));
  const duration_minutes =
    Number.isFinite(rawDuration) && rawDuration >= 10 && rawDuration <= 600
      ? rawDuration
      : 180;

  const roundedSum = Math.round(computedMarks * 100) / 100;
  const rawMaxMarks = Number(raw.max_marks ?? 0);
  const max_marks =
    Number.isFinite(rawMaxMarks) && rawMaxMarks >= 1 && rawMaxMarks <= 1000
      ? Math.round(rawMaxMarks * 100) / 100
      : Math.max(1, roundedSum || 80);

  const title = String(raw.title ?? "")
    .trim()
    .slice(0, 180);
  const exam_name = String(raw.exam_name ?? "Unit Test")
    .trim()
    .slice(0, 100);
  const instructions = String(raw.instructions ?? "")
    .trim()
    .slice(0, 4000);

  return {
    title,
    exam_name: exam_name || "Unit Test",
    duration_minutes,
    max_marks,
    instructions,
    sections,
    question_count: sections.reduce((acc, s) => acc + s.questions.length, 0),
    extracted_total_marks: roundedSum,
  };
}

function detectMimeFromBytes(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;
  // PDF: %PDF
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46
  ) {
    return "application/pdf";
  }
  // PNG
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "image/png";
  }
  // JPEG
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  // WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(ALLOWED_ROLES);
  if (!auth.authorized) return auth.response;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "AI Scanner not configured: add GEMINI_API_KEY in server environment.",
      },
      { status: 503 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Invalid multipart form-data upload." },
      { status: 400 }
    );
  }

  const uploadedFiles: File[] = [];
  for (const [, value] of formData.entries()) {
    if (value instanceof File && value.size > 0) {
      uploadedFiles.push(value);
    }
  }

  if (uploadedFiles.length === 0) {
    return NextResponse.json(
      { error: "Please upload 1 PDF file or 1 to 4 question paper photos." },
      { status: 400 }
    );
  }

  const inspected: { file: File; mime: string; bytes: Uint8Array }[] = [];
  for (const file of uploadedFiles) {
    const ab = await file.arrayBuffer();
    const bytes = new Uint8Array(ab);
    const detected = detectMimeFromBytes(bytes);
    const effectiveMime = detected ?? file.type.toLowerCase();

    if (effectiveMime === "application/pdf") {
      if (file.size > MAX_PDF_BYTES) {
        return NextResponse.json(
          { error: `PDF "${file.name}" exceeds the 10MB limit.` },
          { status: 400 }
        );
      }
      inspected.push({ file, mime: "application/pdf", bytes });
    } else if (ALLOWED_IMAGE_MIMES.has(effectiveMime)) {
      if (file.size > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          { error: `Image "${file.name}" exceeds the 10MB limit.` },
          { status: 400 }
        );
      }
      inspected.push({ file, mime: effectiveMime, bytes });
    } else {
      return NextResponse.json(
        {
          error: `Unsupported file "${file.name}". Upload a PDF or JPG/PNG/WEBP image.`,
        },
        { status: 400 }
      );
    }
  }

  const pdfCount = inspected.filter((f) => f.mime === "application/pdf").length;
  const imgCount = inspected.filter((f) => f.mime !== "application/pdf").length;

  if (pdfCount > 0 && (pdfCount > 1 || imgCount > 0)) {
    return NextResponse.json(
      {
        error:
          "Upload either 1 PDF file OR 1 to 4 photos at a time (do not mix PDF and images).",
      },
      { status: 400 }
    );
  }

  if (imgCount > MAX_IMAGES) {
    return NextResponse.json(
      { error: `Maximum ${MAX_IMAGES} question paper photos allowed per scan.` },
      { status: 400 }
    );
  }

  const parts: Array<
    | { text: string }
    | { inline_data: { mime_type: string; data: string } }
  > = [{ text: EXTRACTION_PROMPT }];

  for (const item of inspected) {
    parts.push({
      inline_data: {
        mime_type: item.mime,
        data: Buffer.from(item.bytes).toString("base64"),
      },
    });
  }

  let geminiRes: Response;
  try {
    geminiRes = await fetch(GEMINI_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.1,
        },
      }),
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Failed to reach Gemini Vision API: ${err.message}`
            : "Failed to reach Gemini Vision API.",
      },
      { status: 502 }
    );
  }

  const geminiJson = (await geminiRes.json().catch(() => ({}))) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
    error?: { message?: string };
  };

  if (!geminiRes.ok) {
    const apiErr =
      geminiJson?.error?.message ||
      `Gemini API returned HTTP ${geminiRes.status}.`;
    return NextResponse.json(
      { error: `AI extraction failed: ${apiErr}` },
      { status: geminiRes.status === 429 ? 429 : 502 }
    );
  }

  const textOutput =
    geminiJson.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? "")
      .join("")
      .trim() ?? "";

  if (!textOutput) {
    return NextResponse.json(
      {
        error:
          "AI returned an empty response. Try a clearer, well-lit photo or sharper PDF.",
      },
      { status: 422 }
    );
  }

  let parsed: RawExtractedPayload;
  try {
    parsed = JSON.parse(stripJsonFence(textOutput)) as RawExtractedPayload;
  } catch {
    return NextResponse.json(
      {
        error:
          "Could not parse structured questions from AI response. Please try scanning again with clearer pages.",
      },
      { status: 422 }
    );
  }

  const normalized = normalizeExtractedPaper(parsed);
  if (normalized.sections.length === 0) {
    return NextResponse.json(
      {
        error:
          "No readable questions were detected. Make sure the image/PDF clearly shows the question paper.",
      },
      { status: 422 }
    );
  }

  return NextResponse.json({ extracted: normalized }, { status: 200 });
}
