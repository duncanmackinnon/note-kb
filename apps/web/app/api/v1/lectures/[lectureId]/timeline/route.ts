import { NextResponse } from "next/server";
import { getTimeline } from "@/lib/repository";

export async function GET(
  _request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  const timeline = await getTimeline(lectureId);
  if (!timeline) {
    return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
  }
  return NextResponse.json({ data: timeline });
}
