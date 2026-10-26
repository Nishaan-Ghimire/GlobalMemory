import { AuthFrame } from "../auth-frame";
import { AccountForm } from "@/components/account-form";
export default function VerifyEmailPage() {
  return <AuthFrame title="Verify your email" description="Request a new confirmation link for your account."><AccountForm mode="verification" /></AuthFrame>;
}
