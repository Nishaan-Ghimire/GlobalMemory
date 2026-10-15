import { AuthFrame } from "@/app/(auth)/auth-frame";
import { ConsentForm } from "@/app/oauth/consent/consent-form";
export default function Preview() {
  return <AuthFrame title="Connect ChatGPT" description="Choose what this assistant can access in Global Memory.">
    <p className="field-hint">Signed in as example@example.com. After approval, you’ll return to chatgpt.com.</p>
    <ConsentForm nonce="synthetic-preview" allowWrite choices={[{id:"one",name:"Personal workspace",projects:[{id:"alpha",name:"Writing project"}]},{id:"two",name:"Team workspace",projects:[{id:"beta",name:"Product research"}]}]} />
  </AuthFrame>;
}
