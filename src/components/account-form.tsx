"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/utils/supabase/client";
import { PasswordInput } from "@/components/password-input";

type Mode = "profile" | "email" | "password" | "recovery" | "reset" | "verification";
export function AccountForm({ mode, initialValue = "" }: { mode: Mode; initialValue?: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initialValue);
  const [current, setCurrent] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [nonce, setNonce] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const password = mode === "password" || mode === "reset";
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError(""); setMessage("");
    if (password && value !== confirmation) { setError("Passwords do not match."); return; }
    setPending(true);
    try {
      const auth = createClient().auth;
      const result = mode === "verification"
        ? await auth.resend({ type: "signup", email: value.trim(), options: { emailRedirectTo: `${window.location.origin}/auth/callback` } })
        : mode === "recovery"
        ? await auth.resetPasswordForEmail(value.trim(), { redirectTo: `${window.location.origin}/auth/callback?next=/reset-password` })
        : await auth.updateUser(mode === "profile" ? { data: { name: value.trim() } }
          : mode === "email" ? { email: value.trim() }
          : { password: value, ...(mode === "password" ? { current_password: current } : {}), ...(nonce ? { nonce } : {}) },
          mode === "email" ? { emailRedirectTo: `${window.location.origin}/auth/callback?next=/dashboard/settings` } : undefined);
      if (result.error) { setError(result.error.message); return; }
      setMessage(mode === "verification" ? "If your account needs verification, a confirmation email is on its way." : mode === "recovery" ? "If an account exists for this email, a reset link is on its way. Open it in this browser."
        : mode === "email" ? "Check your email to confirm the change. You may need to confirm from both addresses."
        : password ? "Your password has been updated." : "Profile saved.");
      if (password) { setValue(""); setCurrent(""); setConfirmation(""); setNonce(""); }
      router.refresh();
    } catch { setError("Could not complete the request. Please try again."); }
    finally { setPending(false); }
  }
  async function reauthenticate() {
    setPending(true); setError(""); setMessage("");
    try {
      const { error } = await createClient().auth.reauthenticate();
      if (error) setError(error.message); else setMessage("Check your email for a security code, then enter it below.");
    } catch { setError("Could not send a security code. Please try again."); }
    finally { setPending(false); }
  }
  return <form className="auth-form" onSubmit={submit} aria-busy={pending}>
    {error && <p className="error" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {mode === "password" && <label>Current password<PasswordInput aria-label="Current password" value={current} onChange={e => setCurrent(e.target.value)} autoComplete="current-password" required /></label>}
    <label>{mode === "profile" ? "Display name" : password ? "New password" : "Email address"}
      {password ? <PasswordInput aria-label="New password" value={value} onChange={e => setValue(e.target.value)} minLength={8} autoComplete="new-password" required />
        : <input type={mode === "profile" ? "text" : "email"} value={value} onChange={e => setValue(e.target.value)} maxLength={mode === "profile" ? 100 : 254} autoComplete={mode === "profile" ? "name" : "email"} pattern={mode === "profile" ? ".*\\S.*" : undefined} required />}
    </label>
    {password && <><p className="muted">Use at least 8 characters.</p><label>Confirm new password<PasswordInput aria-label="Confirm new password" value={confirmation} onChange={e => setConfirmation(e.target.value)} autoComplete="new-password" minLength={8} required /></label>
      <details><summary>Password update asks for a security code?</summary><button type="button" className="secondary" disabled={pending} onClick={reauthenticate}>Send security code</button><label>Security code<input autoComplete="one-time-code" value={nonce} onChange={e => setNonce(e.target.value)} /></label></details></>}
    <button disabled={pending}>{pending ? "Saving…" : mode === "verification" ? "Resend confirmation" : mode === "recovery" ? "Send reset link" : password ? "Update password" : mode === "email" ? "Change email" : "Save profile"}</button>
    {(mode === "recovery" || mode === "verification") && <Link href="/sign-in">Back to sign in</Link>}
    {mode === "reset" && message && <Link href="/dashboard">Continue to your workspace</Link>}
  </form>;
}
