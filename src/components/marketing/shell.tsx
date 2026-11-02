import Link from "next/link";
import { BrandLogo } from "../brand-logo";
export function MarketingHeader() {
  return <><a className="marketing-skip" href="#main-content">Skip to content</a><header className="marketing-header marketing-width"><Link className="marketing-brand" href="/" aria-label="GlobalMemory home"><BrandLogo /><span className="brand-copy">GlobalMemory<small>Github for AI memories</small></span></Link><nav aria-label="Main navigation"><Link href="/#how-it-works">How it works</Link><Link href="/integrations">Integrations</Link><Link href="/docs">Docs</Link><Link href="/pricing">Pricing</Link></nav><a className="marketing-login" href="/dashboard">Open workspace <span aria-hidden="true">↗</span></a></header></>;
}
export function MarketingFooter() {
  return <footer className="marketing-footer marketing-width"><Link className="marketing-brand" href="/"><BrandLogo /><span className="brand-copy">GlobalMemory<small>Github for AI memories</small></span></Link><p>Context that stays with you.</p><nav aria-label="Footer navigation"><Link href="/docs">Docs</Link><Link href="/pricing">Pricing</Link><Link href="/integrations">Connection guides</Link><Link href="/shared-ai-memory">Shared AI memory</Link><a href="/sign-in">Sign in</a><Link href="/#questions">FAQ</Link></nav><small>Open-source self-hosting is planned. Early access is still evolving.</small></footer>;
}
