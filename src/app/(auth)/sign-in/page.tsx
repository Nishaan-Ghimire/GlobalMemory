import { safeNextPath } from "@/server/auth-redirect";
import { AuthFrame } from "../auth-frame";
import { SignInForm } from "./sign-in-form";
export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const value = (await searchParams).next;
  const next = safeNextPath(typeof value === "string" ? value : null);
  return (
    <AuthFrame
      title="Welcome back"
      description="A little context goes a long way."
    >
      <SignInForm next={next} />
    </AuthFrame>
  );
}
