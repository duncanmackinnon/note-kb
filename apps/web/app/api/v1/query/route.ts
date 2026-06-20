import { queryRequestSchema } from "@note-kb/contracts";
import { NextResponse } from "next/server";
import { answerQuery } from "@/lib/repository";

export async function POST(request: Request) {
  const parsed = queryRequestSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid query", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  return NextResponse.json({ data: await answerQuery(parsed.data) });
}
