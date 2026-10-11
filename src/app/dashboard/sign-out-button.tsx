"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { createClient } from "@/utils/supabase/client";

export function SignOutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  return (
    <><button
      type="button"
      className="secondary"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        setError(false);
        try {
          const result = await createClient().auth.signOut({ scope: "local" });
          if (result.error) { setError(true); return; }
          router.push("/sign-in"); router.refresh();
        } catch { setError(true); } finally { setPending(false); }
      }}
    >
      {pending ? "Signing out…" : "Sign out"}
    </button>{error && <p role="alert">Could not sign out. Please try again.</p>}</>
  );
}
