import { NextResponse } from "next/server";
import { z } from "zod";

import { createCourse, listCourses } from "@/lib/repository";

const createCourseBodySchema = z.object({
  title: z.string().min(1).max(200),
  code: z.string().max(40).nullable().optional(),
  term: z.string().max(60).nullable().optional(),
  description: z.string().max(1000).optional(),
});

export async function GET() {
  const courses = await listCourses();
  return NextResponse.json({ data: courses });
}

export async function POST(request: Request) {
  const parsed = createCourseBodySchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid course payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const created = await createCourse(parsed.data);
  return NextResponse.json({ data: created }, { status: 201 });
}
