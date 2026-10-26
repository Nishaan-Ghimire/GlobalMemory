"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
export function SessionControls() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  return <><p>Sign out of all browser sessions. Connected assistants can be revoked separately from Connections. Existing access tokens may remain valid until they expire.</p><button className="secondary" disabled={pending} onClick={async () => {
    setPending(true); setError("");
    try { const { error } = await createClient().auth.signOut({ scope: "global" }); if (error) { setError(error.message); return; } router.replace("/sign-in"); router.refresh(); }
    catch { setError("Could not sign out. Please try again."); } finally { setPending(false); }
  }}>{pending ? "Signing out…" : "Sign out everywhere"}</button>{error && <p role="alert" className="error">{error}</p>}</>;
}
