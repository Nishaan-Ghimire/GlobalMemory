"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { PasswordInput } from "@/components/password-input";
import { createClient } from "@/utils/supabase/client";

export function SignUpForm({ next = "/dashboard" }: { next?: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setPending(true);

    try {
      const { data, error } = await createClient().auth.signUp({
        email,
        password,
        options: {
          data: { name, onboarding_tour: "pending" },
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
        },
      });
      if (error) {
        setError(error.message);
        return;
      }
      if (data.session) {
        router.push(next);
        router.refresh();
      } else {
        setMessage("Check your email to confirm your account before signing in.");
      }
    } catch {
      setError(
        "Could not create your account. Please try again.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={onSubmit} aria-busy={pending}>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}

      {message ? <p className="success" role="status">{message}</p> : null}

      <label>
        Name
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="name"
          placeholder="Your name"
          required
        />
      </label>

      <label>
        Email
        <input
          type="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          required
        />
      </label>

      <label>
        Password
        <PasswordInput
          placeholder="Create a password"
          aria-describedby="password-hint"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="new-password"
          minLength={8}
          required
        />
        <span className="field-hint" id="password-hint">
          At least 8 characters.
        </span>
      </label>

      <button type="submit" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </button>

      <p className="alt-action">
        Already have an account? <Link href={`/sign-in?next=${encodeURIComponent(next)}`}>Sign in</Link>
      </p>
    </form>
  );
}
