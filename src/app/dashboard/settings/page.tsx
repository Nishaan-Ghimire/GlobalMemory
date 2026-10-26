import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { AccountForm } from "@/components/account-form";
import { requireUser } from "@/server/session";
import { SessionControls } from "./session-controls";
export default async function SettingsPage() {
  const user = await requireUser();
  return <><PageHeader eyebrow="Account" title="Settings" description="Manage your sign-in details and account security." /><div className="settings-stack">
    <section className="settings-panel"><h2>Email address</h2><AccountForm mode="email" initialValue={user.email} /></section>
    <section className="settings-panel"><h2>Change password</h2><AccountForm mode="password" /><Link href="/forgot-password">Forgot your current password?</Link></section>
    <section className="settings-panel"><h2>Sessions</h2><SessionControls /></section>
  </div></>;
}
