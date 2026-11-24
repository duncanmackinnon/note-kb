import { notFound } from "next/navigation";

import { LocalDevLogin } from "@/components/local-dev-login";
import { WorkspaceShell } from "@/components/workspace-shell";
import { getWorkspaceBootstrap, isSupabaseCloudMode } from "@/lib/repository";
import { createClient } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";

export default async function LectureNotesPage({
  params,
}: {
  params: Promise<{ lectureId: string }>;
}) {
  const { lectureId } = await params;

  if (isSupabaseCloudMode()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return <LocalDevLogin />;
  }

  const bootstrap = await getWorkspaceBootstrap(lectureId);
  if (!bootstrap.lectures.some((lecture) => lecture.id === lectureId)) {
    notFound();
  }

  return <WorkspaceShell initialData={bootstrap} />;
}
