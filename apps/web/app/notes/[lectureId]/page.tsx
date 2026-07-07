import { notFound, redirect } from "next/navigation";

import { LiveNotesWorkspace } from "@/components/live-notes-workspace";
import { LocalDevLogin } from "@/components/local-dev-login";
import { loadLiveWorkspace } from "@/lib/live-data";
import { createClient } from "@/utils/supabase/server";

export default async function LectureNotesPage({
  params,
}: {
  params: Promise<{ lectureId: string }>;
}) {
  if (process.env.DEMO_MODE !== "false") {
    redirect("/demo");
  }

  const { lectureId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return <LocalDevLogin />;

  const workspace = await loadLiveWorkspace();
  if (!workspace) {
    return (
      <main className="live-entry">
        <section className="live-entry-card">
          <h1>No workspace found</h1>
          <p>Restart the local development session to bootstrap a workspace.</p>
        </section>
      </main>
    );
  }

  if (!workspace.lectures.some((lecture) => lecture.id === lectureId)) {
    notFound();
  }

  return <LiveNotesWorkspace data={workspace} initialLectureId={lectureId} />;
}
