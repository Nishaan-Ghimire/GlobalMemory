import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/app/(auth)/auth-frame";
import { getCurrentUser } from "@/server/session";
import { intentCookie, readIntent } from "@/server/oauth/intent";
import { getOAuthClient } from "@/server/oauth/config";
import { listWorkspacesForUser } from "@/server/services/workspace";
import { listProjects } from "@/server/services/project";
import { ConsentForm } from "./consent-form";

export default async function ConsentPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in?next=%2Foauth%2Fcallback");
  let intent;
  try { intent = readIntent((await cookies()).get(intentCookie)?.value); }
  catch { return <AuthFrame title="Connection request expired" description="Return to your assistant and start the connection again."><a href="/dashboard" className="button">Back to your workspace</a></AuthFrame>; }
  if (intent.userId !== user.id) redirect("/oauth/callback");
  const client = getOAuthClient(intent.clientId);
  const memberships = await listWorkspacesForUser(user.id);
  const choices = await Promise.all(memberships.map(async ({ workspace }) => ({ id:workspace.id,name:workspace.name,
    projects:(await listProjects({ userId:user.id,workspaceId:workspace.id })).map(({ id,name }) => ({ id,name })),
  })));
  return <AuthFrame title={`Connect ${client.name}`} description="Choose what this assistant can access in Global Memory.">
    <p className="field-hint">Signed in as {user.email}. After approval, you’ll return to {new URL(intent.redirectUri).host}.</p>
    {client.id.startsWith("gmd_") && <p className="field-hint">This custom app’s name is supplied by its operator and is not verified by GlobalMemory. Check the return address above before allowing access.</p>}
    <ConsentForm choices={choices} nonce={intent.nonce} allowWrite={intent.scopes.includes("memory:write")} />
  </AuthFrame>;
}
