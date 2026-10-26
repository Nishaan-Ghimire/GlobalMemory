import { PageHeader } from "@/components/ui";
import { AccountForm } from "@/components/account-form";
import { requireUser } from "@/server/session";
export default async function ProfilePage() {
  const user = await requireUser();
  return <><PageHeader eyebrow="Account" title="Your profile" description="Manage how you appear in Global Memory." /><section className="settings-panel"><h2>Personal information</h2><p className="muted">{user.email}</p><AccountForm mode="profile" initialValue={user.name} /></section></>;
}
