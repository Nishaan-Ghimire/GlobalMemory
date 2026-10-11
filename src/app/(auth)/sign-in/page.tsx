import { AuthFrame } from "../auth-frame";
import { SignInForm } from "./sign-in-form";
export default function SignInPage() {
  return (
    <AuthFrame
      title="Welcome back"
      description="A little context goes a long way."
    >
      <SignInForm />
    </AuthFrame>
  );
}
