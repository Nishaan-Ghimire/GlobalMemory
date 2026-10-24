import Link from "next/link";
import type { Metadata } from "next";
import { MemoryDemo } from "@/components/marketing/memory-demo";
import { MarketingHeader, MarketingFooter } from "@/components/marketing/shell";
import "./marketing.css";

export const metadata: Metadata = {
  title: "GlobalMemory — Your context. Every assistant.",
  description: "Keep your preferences, project decisions and useful context in one place. Connect AI assistants to a shared memory you control.",
  alternates: { canonical: "https://globalmemory.io" },
  openGraph: { title: "Your context. Every assistant.", description: "One home for the things your AI should remember.", url: "https://globalmemory.io", siteName: "GlobalMemory", type: "website" },
};
const questions = [
  ["Does this copy my entire chat history?", "No. GlobalMemory stores the memories you add and the suggestions you approve. It does not automatically import private conversations or synchronize the built-in memory of another AI service."],
  ["Can I use different accounts and assistants?", "Yes. Connect each supported assistant account to the same GlobalMemory workspace. Each connection has its own permissions and can be revoked independently. Your accounts at other AI services stay separate."],
  ["Which assistants can I connect?", "GlobalMemory provides a remote MCP endpoint with OAuth and a local MCP adapter. Setup guides are available for ChatGPT and Claude; hosted end-to-end verification is still in progress. Gemini CLI and other MCP clients can use the adapter. Gemini web and GLM integrations are planned, not available native integrations."],
  ["What can an assistant change?", "Read-only connections can retrieve permitted memories. With write access, assistants can propose new memories and edits for your review, and archive permitted memories. Project restrictions limit access while allowing shared workspace context."],
  ["Will I be able to self-host?", "That is the plan. We intend to release an open-source version for builders who want to run their own instance. The public release, license and supported self-hosting package are not available yet."],
];
export default function HomePage() {
  return <div className="marketing">
    <MarketingHeader />
    <main id="main-content">
      <section className="landing-hero marketing-width">
        <div className="hero-copy"><span className="release-label"><span /> Building in public · Early access</span>
          <h1>Your context.<br /><span>Every assistant.</span></h1>
          <p className="hero-description">You shouldn’t have to introduce yourself every time you switch AI. Give your preferences, projects and decisions a home that travels with you.</p>
          <div className="marketing-actions"><Link className="marketing-button primary" href="/sign-up">Create your memory <span aria-hidden="true">↗</span></Link><a className="marketing-button secondary" href="#how-it-works">See how it works <span aria-hidden="true">↓</span></a></div>
          <p className="hero-note">One workspace. Separate connections. You stay in control.</p>
        </div>
        <MemoryDemo />
      </section>
      <section className="assistant-strip marketing-width" aria-label="Integration direction"><p>Built for a world with more than one AI.</p><div><span>ChatGPT</span><span>Claude</span><span>Gemini CLI</span><span>MCP clients</span></div><small>Connect through MCP. Client support and setup vary. <Link href="/integrations">Check compatibility →</Link></small></section>
      <section className="marketing-width story-section" id="how-it-works"><div className="section-intro"><p className="marketing-eyebrow">LESS REPEATING. MORE DOING.</p><h2>Pick up where<br />you left off.</h2><p>Your best ideas shouldn’t get stranded in a chat window. Keep the useful parts, then bring them into your next conversation.</p></div><div className="steps">
        <article><span>01</span><div><h3>Give your context a home</h3><p>Add the preferences, facts and decisions you want to reuse. Organize project-specific details separately from shared workspace context.</p></div></article>
        <article><span>02</span><div><h3>Connect your assistants</h3><p>Authorize a supported assistant to use your workspace. Use separate connections for different tools and accounts, with the access each one needs.</p></div></article>
        <article><span>03</span><div><h3>Keep the memories that matter</h3><p>Ask an assistant to retrieve relevant context. Review its proposed additions and edits before they become confirmed memories.</p></div></article>
      </div></section>
      <section className="control-section"><div className="marketing-width control-grid"><div><p className="marketing-eyebrow">YOUR MEMORY. YOUR CALL.</p><h2>Shared context.<br />Considered access.</h2><p>You decide what belongs in memory, which project it belongs to, and which connections can use it.</p><Link className="marketing-button secondary" href="/integrations">Explore the connection guides <span aria-hidden="true">↗</span></Link></div><div className="control-details"><article><span aria-hidden="true">↳</span><h3>Review before remembering</h3><p>Assistant additions and edits enter your review queue. Confirm what is useful; leave the rest out.</p></article><article><span aria-hidden="true">◎</span><h3>Access with boundaries</h3><p>Start with read-only access. Restrict connections to a project and revoke them from your workspace.</p></article><article><span aria-hidden="true">↶</span><h3>Context with a history</h3><p>Versioned edits and revision snapshots preserve how a memory changed. Export your current memories when you need them.</p></article></div></div></section>
      <section className="marketing-width faq-section" id="questions"><div><p className="marketing-eyebrow">A FEW USEFUL DETAILS</p><h2>Good questions.</h2></div><div>{questions.map(([question, answer])=><details key={question}><summary>{question}<span aria-hidden="true">+</span></summary><p>{answer}</p></details>)}</div></section>
      <section className="marketing-width closing-section"><p className="marketing-eyebrow">START WITH SOMETHING WORTH REMEMBERING</p><h2>A little less context switching.<br />A lot more continuity.</h2><Link className="marketing-button primary" href="/sign-up">Create your memory <span aria-hidden="true">↗</span></Link><p>Early access · Help shape what comes next.</p></section>
    </main><MarketingFooter />
  </div>;
}
