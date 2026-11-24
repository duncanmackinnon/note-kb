import { NextResponse } from "next/server";
import { getStudyQueue } from "@/lib/repository";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const courseId = searchParams.get("courseId") ?? undefined;
  return NextResponse.json({ data: await getStudyQueue(courseId) });
}
