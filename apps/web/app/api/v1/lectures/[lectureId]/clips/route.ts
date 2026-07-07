import { NextResponse } from "next/server";
import { getClips } from "@/lib/repository";

export async function GET(
  _request: Request,
  context: { params: Promise<{ lectureId: string }> },
) {
  const { lectureId } = await context.params;
  return NextResponse.json({ data: await getClips(lectureId) });
}
