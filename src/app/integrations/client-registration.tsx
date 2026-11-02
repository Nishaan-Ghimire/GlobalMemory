"use client";
import { useState } from "react";

export function ClientRegistration({ name }: { name:string }) {
  const [clientId,setClientId] = useState("");
  const [error,setError] = useState("");
  const [pending,setPending] = useState(false);
  return <details id="oauth-client" className="integration-guide"><summary>Create a provided OAuth client (optional)</summary>
    <p>Use this only if your assistant cannot register automatically and shows an exact OAuth redirect URI. This creates a public client ID, not a connection or permission grant.</p>
    <form className="auth-form" onSubmit={async (event) => {
      event.preventDefault(); if (pending) return;
      const values = new FormData(event.currentTarget);
      setPending(true); setError(""); setClientId("");
      try {
        const response = await fetch("/oauth/register",{ method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({client_name:name,redirect_uris:[String(values.get("redirectUri"))],token_endpoint_auth_method:"none"}) });
        const result = await response.json();
        if (!response.ok || typeof result.client_id !== "string") throw new Error("Registration failed. Check the exact HTTPS callback URI and try again.");
        setClientId(result.client_id);
      } catch { setError("Registration failed. Check the exact HTTPS callback URI and try again."); }
      finally { setPending(false); }
    }}>
      <label>Exact OAuth redirect URI<input type="url" name="redirectUri" placeholder="https://assistant.example/oauth/callback" required maxLength={256} /></label>
      <button type="submit" disabled={pending}>{pending ? "Creating…" : "Create public client ID"}</button>
      {error && <p role="alert">{error}</p>}
      {clientId && <label>Public client ID<textarea readOnly value={clientId} rows={5} onFocus={(event) => event.currentTarget.select()} /><span className="field-hint">Copy this into your assistant’s client ID field. Leave its client secret empty. Sign-in and permission approval come next.</span></label>}
    </form>
  </details>;
}
