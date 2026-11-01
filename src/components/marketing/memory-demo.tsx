"use client";
import { useState } from "react";
import { BrandLogo } from "../brand-logo";
const examples = {
  Preferences: { memory: "Keep explanations concise. Use practical examples and TypeScript.", prompt: "Help me understand this API.", answer: "Let’s walk through a short TypeScript example.", source: "Your preferences" },
  Projects: { memory: "Our app uses Next.js and Supabase. We test changes in sandbox before production.", prompt: "What should I use for authentication?", answer: "Your project already uses Supabase. Let’s build on that.", source: "Project · Atlas" },
  Decisions: { memory: "We chose email sign-in for the first release. Social sign-in comes later.", prompt: "What did we decide for launch?", answer: "Email sign-in first. Social sign-in is a later milestone.", source: "Decision · First release" },
};
export function MemoryDemo() {
  const [selected, setSelected] = useState<keyof typeof examples>("Preferences");
  const example = examples[selected];
  return <section className="memory-demo" aria-label="Interactive example of shared memory"><div className="demo-topline"><span className="demo-status" /> ONE MEMORY, MORE POSSIBILITIES <span className="demo-example">Illustration</span></div><div className="demo-tabs" role="group" aria-label="Choose an example">{(Object.keys(examples) as Array<keyof typeof examples>).map(key=><button key={key} aria-pressed={key === selected} onClick={()=>setSelected(key)}>{key}</button>)}</div><div className="demo-flow" aria-live="polite"><div className="memory-example"><div className="memory-example-heading"><BrandLogo size={32} /><span>GlobalMemory<small>{example.source}</small></span><span className="confirmed-badge">Confirmed</span></div><p>{example.memory}</p></div><div className="demo-connector" aria-hidden="true"><span />↓<span /></div><div className="assistant-example"><div className="assistant-example-heading"><span className="assistant-avatar" aria-hidden="true">✳</span><span>Your next assistant</span><span className="context-badge">Context retrieved</span></div><p className="demo-prompt">{example.prompt}</p><p className="demo-answer">{example.answer}</p></div></div><div className="demo-bottom"><span aria-hidden="true">◎</span> Same context. A fresh conversation.</div></section>;
}
