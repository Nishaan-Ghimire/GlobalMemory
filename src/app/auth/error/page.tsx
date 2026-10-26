import Link from "next/link";
import { AuthFrame } from "@/app/(auth)/auth-frame";
export default function AuthErrorPage() {
  return <AuthFrame title="This link could not be verified" description="It may have expired or already been used."><p><Link href="/forgot-password">Request a new password reset link</Link></p><p><Link href="/verify-email">Resend your verification email</Link></p><Link href="/sign-in">Back to sign in</Link></AuthFrame>;
}
