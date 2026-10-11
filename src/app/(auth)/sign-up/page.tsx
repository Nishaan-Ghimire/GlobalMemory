import { AuthFrame } from "../auth-frame";
import { SignUpForm } from "./sign-up-form";
export default function SignUpPage() {
  return (
    <AuthFrame
      title="Make room for better ideas"
      description="One home for everything your assistants should know."
    >
      <SignUpForm />
    </AuthFrame>
  );
}
