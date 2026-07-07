import type { Route } from "next";
import { redirect } from "next/navigation";

import { LiveNotesWorkspace } from "@/components/live-notes-workspace";
import { LocalDevLogin } from "@/components/local-dev-login";
import { loadLiveWorkspace } from "@/lib/live-data";
import { createClient } from "@/utils/supabase/server";

export default async function NotesPage() {
  if (process.env.DEMO_MODE !== "false") {
    redirect("/demo");
  }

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

  const firstLecture =
    workspace.lectures.find((lecture) => lecture.status === "ready") ??
    workspace.lectures[0];
  if (firstLecture) redirect(`/notes/${firstLecture.id}` as Route);

  return <LiveNotesWorkspace data={workspace} />;
}
