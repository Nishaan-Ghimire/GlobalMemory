import type { Metadata } from "next";
import Link from "next/link";
import { MarketingHeader, MarketingFooter } from "@/components/marketing/shell";
import "../marketing.css";

export const metadata: Metadata = {
  title: "Pricing | GlobalMemory",
  description: "Start using GlobalMemory for free. Plus and Team plans are coming soon.",
  alternates: { canonical: "https://globalmemory.io/pricing" },
};

export default function PricingPage() {
  return <div className="marketing"><MarketingHeader />
    <main id="main-content" className="marketing-width integration-main pricing-main">
      <p className="marketing-eyebrow">PRICING</p>
      <h1>Start free.<br /><span>Keep your context.</span></h1>
      <p className="integration-lede">Build a shared memory for your AI conversations. Free is available today. More plans are on the way.</p>
      <div className="pricing-grid">
        <section className="pricing-card pricing-free" aria-labelledby="free-title">
          <span className="plan-status">AVAILABLE NOW</span><h2 id="free-title">Free</h2>
          <p className="plan-price">$0 <span>/ month</span></p>
          <p>A place to start remembering.</p>
          <a className="marketing-button primary" href="/sign-up">Get started free →</a>
          <ul><li>Organize context into projects</li><li>Save and search memories</li><li>Connect assistants through MCP</li><li>Choose connection permissions</li><li>Edit and archive memories</li><li>Import and export your memories</li></ul>
        </section>
        {(["Plus", "Team"] as const).map(name => <section className="pricing-card" key={name} aria-labelledby={`${name.toLowerCase()}-title`}>
          <span className="plan-status upcoming">COMING SOON</span><h2 id={`${name.toLowerCase()}-title`}>{name}</h2>
          <p className="plan-placeholder">More to come.</p>
          <p>{name === "Plus" ? "For the next chapter of your personal AI memory." : "For teams building shared context together."}</p>
          <p className="plan-unavailable">Coming soon</p>
          <p className="plan-details">Features and pricing will be announced when this plan is ready.</p>
        </section>)}
      </div>
      <p className="pricing-note">Only the Free plan is currently available. <Link href="/docs">See how to get started →</Link></p>
    </main><MarketingFooter /></div>;
}
