"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";

const steps = [
  { title: "Welcome to GlobalMemory", label: "Your shared context", description: "Keep useful context in one workspace so you can bring it into your next AI conversation. This quick tour shows you where to start.", example: "One workspace → shared context across connected assistants" },
  { title: "Give your context a home", label: "Projects & memories", description: "Create a project for related work. In Memories, save a preference, fact, decision, constraint, or progress update. Use workspace-wide memories for context that applies everywhere.", example: "Try a preference: “Use TypeScript for examples in this project.”" },
  { title: "Connect your assistant", label: "Connections", description: "Open Connections to give an assistant access to this workspace. Choose Read only or Read and write, and optionally restrict it to one project. Follow the Docs connection guides for your assistant.", example: "Use the same workspace for assistants that should share context." },
  { title: "Stay in control", label: "Manage & retrieve", description: "Assistant saves and edits take effect directly. Open Memories to check what was saved, edit details, or archive outdated context. Search and connected assistants can retrieve your saved memories. Revoke a connection whenever you want to end its access.", example: "Next: follow the Getting started checklist to create your first project, save a memory, and test retrieval." },
];

export function WelcomeTour({ workspaceId }: { workspaceId: string }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void createClient().auth.getUser().then(({ data }) => {
      if (active && data.user?.user_metadata.onboarding_tour === "pending") setOpen(true);
    }).catch(() => { /* The replay button remains available if session loading fails. */ });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const element = dialog.current;
    if (open && element && !element.open) element.showModal();
    else if (!open && element?.open) element.close();
  }, [open]);

  useEffect(() => {
    if (open) heading.current?.focus();
  }, [open, step]);

  async function finish(goToChecklist = false) {
    setPending(true);
    setError(null);
    try {
      const { error } = await createClient().auth.updateUser({ data: { onboarding_tour: "complete" } });
      if (error) throw error;
      setOpen(false);
      trigger.current?.focus();
      if (goToChecklist) router.push(`/dashboard/w/${workspaceId}/onboarding`);
    } catch {
      setError("Could not save your tour preference. Try again, or close for now.");
    } finally {
      setPending(false);
    }
  }

  const current = steps[step]!;
  return <>
    <button className="button secondary tour-trigger" ref={trigger} onClick={() => { setStep(0); setError(null); setOpen(true); }}>Take a tour</button>
    <dialog ref={dialog} className="welcome-tour" aria-labelledby="tour-title" aria-describedby="tour-description" onCancel={event => { event.preventDefault(); if (!pending) void finish(); }}>
      <div className="tour-topline"><span className="eyebrow">WELCOME TOUR · {step + 1} OF {steps.length}</span><button className="button secondary" disabled={pending} onClick={() => void finish()}>Skip tour</button></div>
      <div className="tour-progress" aria-hidden="true">{steps.map((_, index) => <span key={index} className={index <= step ? "active" : ""} />)}</div>
      <p className="section-label">{current.label}</p>
      <h2 id="tour-title" tabIndex={-1} ref={heading}>{current.title}</h2>
      <p id="tour-description">{current.description}</p>
      <div className="tour-example">{current.example}</div>
      {error && <p className="error" role="alert">{error} <button className="button secondary" onClick={() => { setOpen(false); trigger.current?.focus(); }}>Close for now</button></p>}
      <div className="tour-actions"><button className="button secondary" disabled={step === 0 || pending} onClick={() => setStep(value => value - 1)}>Back</button>
        {step < steps.length - 1 ? <button disabled={pending} onClick={() => setStep(value => value + 1)}>Next →</button> : <button disabled={pending} onClick={() => void finish(true)}>{pending ? "Saving…" : "Let’s get started →"}</button>}
      </div>
    </dialog>
  </>;
}
