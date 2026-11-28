import { WorkspaceShell } from "@/components/workspace-shell";
import { getWorkspaceBootstrap } from "@/lib/repository";

export const dynamic = "force-dynamic";

export default async function Home() {
  const bootstrap = await getWorkspaceBootstrap();
  return <WorkspaceShell initialData={bootstrap} />;
}
