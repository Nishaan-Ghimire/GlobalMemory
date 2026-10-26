"use client";
import { useState } from "react";

type Choice = { id:string; name:string; projects:{ id:string; name:string }[] };
export function ConsentForm({ choices,nonce,allowWrite }: { choices:Choice[]; nonce:string; allowWrite:boolean }) {
  const [workspace,setWorkspace] = useState(choices[0]?.id ?? "");
  const [pending,setPending] = useState(false);
  const selected = choices.find((choice) => choice.id === workspace);
  return <form action="/oauth/decision" method="post" className="auth-form" aria-busy={pending} onSubmit={(event) => { if (pending) event.preventDefault(); else setPending(true); }}>
    <input type="hidden" name="csrf" value={nonce} />
    <label>Workspace<select name="workspaceId" value={workspace} onChange={(event) => setWorkspace(event.target.value)} required>
      {choices.map((choice) => <option key={choice.id} value={choice.id}>{choice.name}</option>)}
    </select></label>
    {!allowWrite && <p className="field-hint">This assistant explicitly requested read-only access. To propose memories, reconnect with scopes memory:read memory:write in the assistant’s OAuth settings.</p>}
    <label>Project<select name="projectId" key={workspace} defaultValue="">
      <option value="">All projects in this workspace</option>
      {selected?.projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
    </select><span className="field-hint">A project restriction also allows reading workspace-wide memories.</span></label>
    <label>Permission<select name="permission" defaultValue="read">
      <option value="read">Read only</option>
      {allowWrite ? <option value="read_write">Read and write</option> : null}
    </select></label>
    <p className="field-hint">Read access includes memories and their current status. Saves and edits follow your workspace review policy, which may accept them automatically or require review. You can revoke access in Connections.</p>
    <button type="submit" name="decision" value="approve" disabled={!workspace} aria-disabled={pending}>{pending ? "Connecting…" : "Allow access"}</button>
    <button type="submit" name="decision" value="deny" className="secondary" aria-disabled={pending} formNoValidate>Cancel</button>
  </form>;
}
