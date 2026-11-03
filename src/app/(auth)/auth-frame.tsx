import type { ReactNode } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { Brand } from "@/components/ui";

export function AuthFrame({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main className="auth-shell">
      <div className="auth-brand">
        <Brand href="/sign-in" />
      </div>
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-heading">
          <span className="auth-emblem" aria-hidden="true">
            <BrandLogo size={48} />
          </span>
          <h1 id="auth-title">{title}</h1>
          <p>{description}</p>
        </div>
        {children}
      </section>
      <p className="auth-footnote">Your context. Connected.</p>
    </main>
  );
}
