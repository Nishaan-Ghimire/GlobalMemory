import Link from "next/link";
import type { Metadata } from "next";
import { MemoryDemo } from "@/components/marketing/memory-demo";
import { MarketingHeader, MarketingFooter } from "@/components/marketing/shell";
import "./marketing.css";
import "./landing.css";

export const metadata: Metadata = {
  title: "GlobalMemory — Github for AI memories",
  description: "Share saved preferences and project decisions across ChatGPT, Claude and MCP-compatible assistants. Choose permissions and keep control of your AI memory.",
  alternates: { canonical: "https://globalmemory.io" },
  openGraph: { title: "Your context. Every assistant.", description: "One home for the things your AI should remember.", url: "https://globalmemory.io", siteName: "GlobalMemory", type: "website", images:["/opengraph-image"] },
};
const questions = [
  ["Does this copy my entire chat history?", "No. GlobalMemory stores the memories you add and the memories your connected assistants save. It does not automatically import private conversations or synchronize the built-in memory of another AI service."],
  ["Can I use different accounts and assistants?", "Yes. Connect each supported assistant account to the same GlobalMemory workspace. Each connection has its own permissions and can be revoked independently. Your accounts at other AI services stay separate."],
  ["Which assistants can I connect?", "GlobalMemory provides a remote MCP endpoint with OAuth and a local MCP adapter. ChatGPT and Claude shared-memory retrieval has been tested in sandbox. Setup guides and automatic OAuth registration are available for Gemini and Grok, with real account tests pending. Gemini CLI and other compatible MCP clients can use the adapter. Account eligibility and client support vary."],
  ["What can an assistant change?", "Read-only connections can retrieve permitted memories. With write access, assistants save new memories and edits immediately, and archive permitted memories. Project restrictions limit access while allowing shared workspace context."],
  ["Will I be able to self-host?", "That is the plan. We intend to release an open-source version for builders who want to run their own instance. The public release, license and supported self-hosting package are not available yet."],
];
export default function HomePage() {
  return <div className="marketing landing">
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify({"@context":"https://schema.org","@graph":[{"@type":"Organization","@id":"https://globalmemory.io/#organization",name:"GlobalMemory",url:"https://globalmemory.io",logo:"https://globalmemory.io/brand/global-memory-logo.jpg"},{"@type":"WebSite","@id":"https://globalmemory.io/#website",name:"GlobalMemory",url:"https://globalmemory.io",publisher:{"@id":"https://globalmemory.io/#organization"}},{"@type":"SoftwareApplication",name:"GlobalMemory",applicationCategory:"ProductivityApplication",operatingSystem:"Web",url:"https://globalmemory.io",description:"Shared AI memory for saved preferences and project decisions, accessed through scoped MCP connections."},{"@type":"FAQPage",mainEntity:questions.map(([name,text])=>({"@type":"Question",name,acceptedAnswer:{"@type":"Answer",text}}))}]}).replace(/</g,"\\u003c")}} />
    <MarketingHeader />
    <main id="main-content">
      <section className="landing-hero marketing-width">
        <div className="hero-copy"><span className="release-label"><span /> One memory layer. Every conversation.</span>
          <h1>New conversation.<br /><span>Same you.</span></h1>
          <p className="hero-subtitle">Github for AI memories</p>
          <p className="hero-description">Your preferences, projects, and decisions.<br className="desktop-break" /> Remembered across the AI tools you use.</p>
          <div className="marketing-actions"><a className="marketing-button primary" href="/sign-up">Start your memory <span aria-hidden="true">↗</span></a><a className="marketing-button secondary" href="#workflow-demo"><span className="play-icon" aria-hidden="true">▷</span> Explore the workflow</a></div>
          <p className="hero-note">Early access <span>·</span> Your context. Your control.</p>
        </div>
        <div className="hero-demo-heading"><span>CONTEXT THAT GOES WITH YOU</span><span>Click around. See how it connects. ↓</span></div>
        <MemoryDemo />
      </section>
      <section className="assistant-strip marketing-width" aria-label="Supported integration options"><p>Different assistants. One continuous thread.</p><div><span><b aria-hidden="true">◎</b> ChatGPT</span><span><b aria-hidden="true">✳</b> Claude</span><span><b aria-hidden="true">✧</b> Gemini CLI</span><span><b aria-hidden="true">⌘</b> MCP clients</span></div><small>Connect through MCP. Client support and setup vary. <Link href="/integrations">Check compatibility →</Link></small></section>
      <section className="marketing-width story-section" id="how-it-works"><div className="section-intro"><p className="marketing-eyebrow">THE GLOBAL MEMORY WORKFLOW</p><h2>Good context deserves<br />a longer memory.</h2><p>Your best ideas shouldn’t get stranded in a chat window. Keep the useful parts, then bring them into your next conversation.</p></div><div className="steps">
        <article><span>01</span><div><h3>Save what matters</h3><p>Add the preferences, facts and decisions you want to reuse. Organize project-specific details separately from shared workspace context.</p></div></article>
        <article><span>02</span><div><h3>Connect once. Carry it forward.</h3><p>Authorize a supported assistant to use your workspace. Use separate connections for different tools and accounts, with the access each one needs.</p></div></article>
        <article><span>03</span><div><h3>Start your next chat a step ahead.</h3><p>Ask an assistant to retrieve relevant context. New memories and edits are saved immediately, ready for the next conversation.</p></div></article>
      </div></section>
      <section className="control-section"><div className="marketing-width control-grid"><div><p className="marketing-eyebrow">YOUR MEMORY. YOUR CALL.</p><h2>Shared context.<br />Considered access.</h2><p>You decide what belongs in memory, which project it belongs to, and which connections can use it.</p><Link className="marketing-button secondary" href="/integrations">Explore the connection guides <span aria-hidden="true">↗</span></Link></div><div className="control-details"><article><span aria-hidden="true">↳</span><h3>Keep memory in your hands</h3><p>Inspect saved memories, edit the details, and archive context you no longer need.</p></article><article><span aria-hidden="true">◎</span><h3>Access with boundaries</h3><p>Start with read-only access. Restrict connections to a project and revoke them from your workspace.</p></article><article><span aria-hidden="true">↶</span><h3>Context with a history</h3><p>Versioned edits and revision snapshots preserve how a memory changed. Export your current memories when you need them.</p></article></div></div></section>
      <section className="marketing-width faq-section" id="questions"><div><p className="marketing-eyebrow">A FEW USEFUL DETAILS</p><h2>Good questions.</h2></div><div>{questions.map(([question, answer])=><details key={question}><summary>{question}<span aria-hidden="true">+</span></summary><p>{answer}</p></details>)}</div></section>
      <section className="marketing-width closing-section"><p className="marketing-eyebrow">START WITH SOMETHING WORTH REMEMBERING</p><h2>Your next conversation<br />shouldn’t start from zero.</h2><a className="marketing-button primary" href="/sign-up">Start your memory <span aria-hidden="true">↗</span></a><p>Early access · Help shape what comes next.</p></section>
    </main><MarketingFooter />
  </div>;
}
