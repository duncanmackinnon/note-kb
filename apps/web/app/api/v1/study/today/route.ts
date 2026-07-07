import { NextResponse } from "next/server";
import { getStudyQueue } from "@/lib/repository";

export async function GET() {
  return NextResponse.json({ data: await getStudyQueue() });
}
