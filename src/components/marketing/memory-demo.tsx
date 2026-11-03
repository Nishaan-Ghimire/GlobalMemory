"use client";

import { useState } from "react";
import { BrandLogo } from "../brand-logo";

const examples = {
  "Your preferences": { label: "Workspace memory", memory: "Keep explanations concise. Use practical examples and TypeScript.", prompt: "Help me understand this API.", answer: "Let’s start with a short TypeScript example. I’ll keep it practical.", tag: "preferences" },
  "Project context": { label: "Project · Atlas", memory: "Atlas uses Next.js and Supabase. Use the existing stack for new features.", prompt: "How should we add authentication?", answer: "Atlas already uses Supabase. Let’s use Supabase Auth with your Next.js app.", tag: "atlas" },
  "Team decisions": { label: "Decision · First release", memory: "We chose email sign-in for launch. Social sign-in comes in a later release.", prompt: "What did we decide for launch?", answer: "Email sign-in comes first. Social sign-in is planned for a later release.", tag: "decisions" },
};
const stages = ["Capture context", "Keep it organized", "Recall anywhere"];
const assistants = ["ChatGPT", "Claude", "MCP client"];

export function MemoryDemo() {
  const [selected, setSelected] = useState<keyof typeof examples>("Your preferences");
  const [stage, setStage] = useState(2);
  const [assistant, setAssistant] = useState("Claude");
  const example = examples[selected];

  return <section className="workflow-demo" id="workflow-demo" aria-label="Interactive Global Memory workflow">
    <div className="workflow-toolbar"><span><i /> Interactive playground</span><span>Sample memories · no account needed</span></div>
    <div className="workflow-examples" role="group" aria-label="Choose a memory example">{(Object.keys(examples) as Array<keyof typeof examples>).map(key => <button key={key} aria-pressed={selected === key} onClick={() => setSelected(key)}>{key}</button>)}</div>
    <div className="workflow-canvas">
      <div className="workflow-source"><span className="canvas-label">01 / A CONVERSATION</span><div className="source-app"><span className="app-symbol">✳</span> Your assistant <span className="tiny-label">MCP</span></div><p>“Remember this for next time.”</p><div className="source-message" key={selected}>{example.memory}</div><span className="source-caption">Useful context, captured once.</span></div>
      <div className="workflow-wire" aria-hidden="true"><span />→</div>
      <div className="workflow-memory"><div className="memory-card-header"><BrandLogo size={36} /><div>GlobalMemory<small>Your context, connected</small></div><span aria-hidden="true">⋮</span></div><div className="memory-card-body" key={selected}><span className="canvas-label">{example.label}</span><p>{example.memory}</p><div className="memory-tags"><span>#{example.tag}</span><span>✓ Saved</span></div></div><div className="memory-card-footer"><span>↳ Version history</span><span>Scoped access ↗</span></div></div>
      <div className="workflow-wire" aria-hidden="true"><span />→</div>
      <div className="workflow-destinations"><span className="canvas-label">03 / YOUR NEXT ASSISTANT</span>{assistants.map((name, index) => <button key={name} aria-pressed={assistant === name} onClick={() => { setAssistant(name); setStage(2); }}><span className={`destination-icon destination-${index}`} aria-hidden="true">{["◎", "✳", "⌘"][index]}</span>{name}<span className="destination-status">{assistant === name ? "Connected" : "Try it"}</span></button>)}<p>Separate connections. Shared context.</p></div>
    </div>
    <div className="workflow-output" aria-live="polite" aria-atomic="true" key={`${selected}-${stage}-${assistant}`}><div className="output-icon" aria-hidden="true">{["↳", "▤", "✦"][stage]}</div><div><span className="canvas-label">{["01 / CAPTURE", "02 / ORGANIZE", `03 / RECALL WITH ${assistant.toUpperCase()}`][stage]}</span><p>{["Save the useful parts of a conversation as reusable memory.", `Keep this memory in ${example.label.toLowerCase()}, with a record of changes.`, example.prompt][stage]}</p>{stage === 2 && <div className="output-answer"><span aria-hidden="true">↳</span> {example.answer} <span className="retrieved-label">✓ Context retrieved</span></div>}</div></div>
    <div className="workflow-stages" role="group" aria-label="Explore workflow steps">{stages.map((name, index) => <button key={name} aria-pressed={stage === index} onClick={() => setStage(index)}><span>0{index + 1}</span>{name}<span aria-hidden="true">↗</span></button>)}</div>
    <p className="workflow-disclaimer">Illustrative workflow. Assistants retrieve permitted context through MCP; built-in chat histories stay separate.</p>
  </section>;
}
