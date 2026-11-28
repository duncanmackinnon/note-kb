import { NextResponse } from "next/server";

import {
  getWorkspaceBootstrap,
  loadSampleLectureIntoWorkspace,
} from "@/lib/repository";

export async function POST() {
  try {
    const loaded = await loadSampleLectureIntoWorkspace();
    const bootstrap = await getWorkspaceBootstrap(loaded.lectureId);
    return NextResponse.json({ data: { loaded, bootstrap } }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not load sample lecture." },
      { status: 500 },
    );
  }
}
