import Link from "next/link";
export default function AuthErrorPage() {
  return <main className="auth-shell"><section className="card"><h1>Could not confirm your sign-in</h1><p>The link may be expired or already used. Try signing in again or request a new confirmation email.</p><Link href="/sign-in">Back to sign in</Link></section></main>;
}
