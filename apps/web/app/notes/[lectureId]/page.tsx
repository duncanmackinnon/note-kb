import { notFound } from "next/navigation";

import { WorkspaceShell } from "@/components/workspace-shell";
import { getWorkspaceBootstrap } from "@/lib/repository";

export const dynamic = "force-dynamic";

export default async function LectureNotesPage({
  params,
}: {
  params: Promise<{ lectureId: string }>;
}) {
  const { lectureId } = await params;
  const bootstrap = await getWorkspaceBootstrap(lectureId);
  if (!bootstrap.lectures.some((lecture) => lecture.id === lectureId)) {
    notFound();
  }

  return <WorkspaceShell initialData={bootstrap} />;
}
