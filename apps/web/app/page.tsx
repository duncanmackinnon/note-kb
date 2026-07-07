import { CS230DemoPage } from "@/components/cs230-demo-page";
import { LiveDashboard } from "@/components/live-dashboard";
import { LocalDevLogin } from "@/components/local-dev-login";
import { loadLiveWorkspace } from "@/lib/live-data";
import { createClient } from "@/utils/supabase/server";

export default async function Home() {
  if (process.env.DEMO_MODE !== "false") {
    return <CS230DemoPage />;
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
  return <LiveDashboard data={workspace} />;
}
