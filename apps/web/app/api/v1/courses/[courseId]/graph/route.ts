import { NextResponse } from "next/server";
import { getConceptGraph } from "@/lib/repository";

export async function GET(
  _request: Request,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  return NextResponse.json({ data: await getConceptGraph(courseId) });
}
