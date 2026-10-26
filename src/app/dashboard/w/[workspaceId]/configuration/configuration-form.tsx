"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { MemoryReviewMode } from "@/lib/types";
import { saveConfiguration } from "./actions";
const options = [
  ["accept_all", "Accept all memories", "Save assistant memories and edits immediately, without proposals."],
  ["review_sensitive", "Review sensitive or ambiguous memories", "Default. Save routine memories immediately. Review permission-related, private, or uncertain content."],
  ["review_all", "Review every memory", "Keep every assistant save and edit as a proposal until you confirm it."],
] as const;
export function ConfigurationForm({ workspaceId, name, mode, canEdit }: { workspaceId: string; name: string; mode: MemoryReviewMode; canEdit: boolean }) {
  const router = useRouter();
  const [selected, setSelected] = useState(mode);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  return <form onSubmit={async event => {
    event.preventDefault(); const form = new FormData(event.currentTarget); setPending(true); setError(""); setSaved(false);
    try { const result = await saveConfiguration(workspaceId, form); if (!result.ok) setError(result.error ?? "Could not save."); else { setSaved(true); router.refresh(); } }
    catch { setError("Could not save configuration. Please try again."); } finally { setPending(false); }
  }} aria-busy={pending}>
    {!canEdit && <p role="status">Only workspace owners can change these settings.</p>}
    <label>Workspace name<input name="name" defaultValue={name} maxLength={100} required disabled={!canEdit || pending} /></label>
    <fieldset className="review-options" disabled={!canEdit || pending}><legend>Global memory review</legend>
      {options.map(([value, title, description]) => <label className="review-option" key={value}><input type="radio" name="mode" value={value} checked={selected === value} onChange={() => { setSelected(value); setSaved(false); }} /><span><strong>{title}</strong><small>{description}</small></span></label>)}
    </fieldset>
    <p className="muted">Applies to new saves and edits from connected assistants in this workspace and its projects. Existing proposals still need review. Manual changes and explicit archive requests keep their existing behavior.</p>
    {selected === "review_sensitive" && <p className="muted">Sensitivity checks use assistant flags and text patterns. Choose review every memory if you want to approve everything.</p>}
    {error && <p className="error" role="alert">{error}</p>}{saved && <p role="status">Configuration saved.</p>}
    {canEdit && <button disabled={pending}>{pending ? "Saving…" : "Save configuration"}</button>}
  </form>;
}
