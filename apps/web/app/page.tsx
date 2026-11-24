import { LocalDevLogin } from "@/components/local-dev-login";
import { WorkspaceShell } from "@/components/workspace-shell";
import { getWorkspaceBootstrap, isSupabaseCloudMode } from "@/lib/repository";
import { createClient } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (isSupabaseCloudMode()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return <LocalDevLogin />;
  }

  const bootstrap = await getWorkspaceBootstrap();
  return <WorkspaceShell initialData={bootstrap} />;
}
