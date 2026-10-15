import { safeNextPath } from "@/server/auth-redirect";
import { AuthFrame } from "../auth-frame";
import { SignUpForm } from "./sign-up-form";
export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const value = (await searchParams).next;
  const next = safeNextPath(typeof value === "string" ? value : null);
  return (
    <AuthFrame
      title="Make room for better ideas"
      description="One home for everything your assistants should know."
    >
      <SignUpForm next={next} />
    </AuthFrame>
  );
}
