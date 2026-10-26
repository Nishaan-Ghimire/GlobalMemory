import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { integrations } from "@/content/integrations";
import { MarketingHeader, MarketingFooter } from "@/components/marketing/shell";
import { ClientRegistration } from "../client-registration";
import "../../marketing.css";

export const dynamicParams = false;
export function generateStaticParams() { return integrations.map(({slug}) => ({assistant:slug})); }
export async function generateMetadata({params}: {params:Promise<{assistant:string}>}):Promise<Metadata> {
  const {assistant} = await params;
  const app = integrations.find(({slug}) => slug === assistant);
  if (!app) return {};
  const url = `https://globalmemory.io/integrations/${app.slug}`;
  return {title:`${app.name} shared memory: MCP setup | GlobalMemory`,description:app.summary,alternates:{canonical:url},openGraph:{title:`Connect ${app.name} to GlobalMemory`,description:app.summary,url,type:"article"}};
}
export default async function AssistantGuide({params}: {params:Promise<{assistant:string}>}) {
  const {assistant} = await params;
  const app = integrations.find(({slug}) => slug === assistant);
  if (!app) notFound();
  const endpoint = process.env.MCP_PUBLIC_URL || "https://globalmemory.io/mcp";
  return <div className="marketing"><MarketingHeader /><main id="main-content" className="marketing-width integration-main">
    <Link href="/integrations">← All connection guides</Link><p className="marketing-eyebrow">SHARED AI MEMORY · MCP SETUP</p>
    <h1>Connect {app.name}<br />to GlobalMemory.</h1><p className="integration-lede">{app.summary}</p><p className="integration-note">{app.status}</p>
    <section className="integration-guide"><h2>What you need</h2><p>{app.requirements}</p><p>A GlobalMemory account, a workspace and a confirmed test memory. For shared context, select the same workspace when connecting every assistant.</p></section>
    <section className="integration-guide"><h2>Connect your account</h2><p>MCP server URL:</p><pre><code>{endpoint}</code></pre><ol>{app.steps.map((step) => <li key={step}>{step}</li>)}</ol><p><a href={app.source}>Current official {app.name} connection documentation ↗</a></p></section>
    <section className="integration-guide"><h2>Choose read or write access</h2><p>GlobalMemory defaults to Read only. Choose Read and write during consent to allow memories and edits, plus archiving. Your workspace review policy decides which saves and edits need review; the default reviews sensitive or ambiguous memories.</p><p>If you connected previously with read access, disconnect and reconnect to choose a new permission. If the assistant explicitly requests only memory:read, set its requested OAuth scopes to memory:read memory:write first. Organization tool policies can also block writes.</p></section>
    <ClientRegistration name={app.name} />
    <section className="integration-guide"><h2>Test shared memory</h2><ol><li>Ask: “Find my confirmed preferences in GlobalMemory.” Check that the correct tool actually runs.</li><li>With write access, ask: “Propose this test preference in GlobalMemory: I prefer concise explanations.”</li><li>Check the saved status. If proposed, open GlobalMemory’s review queue and confirm it.</li><li>Ask another connected assistant to find it using the same workspace.</li></ol><p>Installation alone does not prove a connection. Complete OAuth, enable the connector in the chat and start a fresh conversation if tools are missing.</p></section>
    <section className="integration-guide"><h2>How is this different from built-in memory?</h2><p>GlobalMemory stores context you deliberately add or approve. It does not copy your full conversation history or automatically synchronize {app.name}’s private built-in memory.</p><p><Link href="/shared-ai-memory">Understand shared AI memory →</Link></p></section>
  </main><MarketingFooter /></div>;
}
