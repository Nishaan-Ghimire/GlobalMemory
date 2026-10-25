import Link from "next/link";
export function MarketingHeader() {
  return <><a className="marketing-skip" href="#main-content">Skip to content</a><header className="marketing-header marketing-width"><Link className="marketing-brand" href="/" aria-label="GlobalMemory home"><span className="memory-mark" aria-hidden="true">g<span>m</span></span>GlobalMemory</Link><nav aria-label="Main navigation"><Link href="/#how-it-works">How it works</Link><Link href="/integrations">Integrations</Link><Link href="/#questions">FAQ</Link></nav><Link className="marketing-login" href="/dashboard">Open workspace <span aria-hidden="true">↗</span></Link></header></>;
}
export function MarketingFooter() {
  return <footer className="marketing-footer marketing-width"><Link className="marketing-brand" href="/">GlobalMemory<span className="footer-dot">.</span></Link><p>Context that stays with you.</p><nav aria-label="Footer navigation"><Link href="/integrations">Connection guides</Link><Link href="/shared-ai-memory">Shared AI memory</Link><Link href="/sign-in">Sign in</Link><Link href="/#questions">FAQ</Link></nav><small>Open-source self-hosting is planned. Early access is still evolving.</small></footer>;
}
