import { PageHeader } from "@/components/ui";
import { requireUser } from "@/server/session";
import { listConnectedClients } from "@/server/services/connection";
import { ConnectedClients } from "./connected-clients";

export default async function SettingsPage() {
  await requireUser();
  const clients = await listConnectedClients();
  return <>
    <PageHeader eyebrow="Your account" title="Settings" description="See which clients have access and disconnect any you no longer use." />
    <ConnectedClients clients={clients} />
  </>;
}
