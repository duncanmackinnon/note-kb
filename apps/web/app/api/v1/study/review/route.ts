import { studyReviewRequestSchema } from "@note-kb/contracts";
import { NextResponse } from "next/server";
import { recordStudyReview } from "@/lib/repository";

export async function POST(request: Request) {
  const parsed = studyReviewRequestSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid study review payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const result = await recordStudyReview(parsed.data);
  return NextResponse.json({ data: result });
}
