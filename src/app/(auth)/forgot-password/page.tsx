import { AuthFrame } from "../auth-frame";
import { AccountForm } from "@/components/account-form";
export default function ForgotPasswordPage() {
  return <AuthFrame title="Forgot your password?" description="We’ll email you a link to reset it."><AccountForm mode="recovery" /></AuthFrame>;
}
