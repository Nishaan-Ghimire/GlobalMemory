import Link from "next/link";
import { AuthFrame } from "../auth-frame";
import { AccountForm } from "@/components/account-form";
import { getCurrentUser } from "@/server/session";
export default async function ResetPasswordPage() {
  const user = await getCurrentUser();
  return <AuthFrame title="Reset your password" description="Choose a new password for your account.">{user ? <AccountForm mode="reset" /> : <p>Your reset session is missing or expired. <Link href="/forgot-password">Request a new reset link</Link>.</p>}</AuthFrame>;
}
