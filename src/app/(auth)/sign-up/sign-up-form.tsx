"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { PasswordInput } from "@/components/password-input";
import { authClient } from "@/lib/auth-client";

export function SignUpForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);

    try {
      const result = await authClient.signUp.email({ name, email, password });
      if (result.error) {
        setError(result.error.message ?? "Could not create your account.");
        return;
      }
      const signInResult = await authClient.signIn.email({ email, password });
      if (signInResult.error) {
        setError(
          "Your account was created. Please use the sign-in link below to continue.",
        );
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError(
        "Could not complete your request. Try signing in if your account was already created.",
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
        Already have an account? <Link href="/sign-in">Sign in</Link>
      </p>
    </form>
  );
}
