import { NextResponse } from "next/server";
import { z } from "zod";

import { deleteCourse, updateCourse } from "@/lib/repository";

const updateCourseSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  code: z.string().max(40).nullable().optional(),
  term: z.string().max(60).nullable().optional(),
  description: z.string().max(1000).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const parsed = updateCourseSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid course update payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const updated = await updateCourse(courseId, parsed.data);
  if (!updated) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }
  return NextResponse.json({ data: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await context.params;
  const deleted = await deleteCourse(courseId);
  if (!deleted) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }
  return NextResponse.json({ data: { deleted: true } });
}
