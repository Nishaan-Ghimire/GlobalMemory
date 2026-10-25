import { ImageResponse } from "next/og";
export const alt = "GlobalMemory — Shared memory for your AI assistants";
export const size = { width:1200,height:630 };
export const contentType = "image/png";
export default function Image() {
  return new ImageResponse(<div style={{display:"flex",flexDirection:"column",justifyContent:"space-between",width:"100%",height:"100%",background:"#fafbf8",color:"#22332a",padding:72}}><div style={{fontSize:32}}>GlobalMemory</div><div style={{display:"flex",flexDirection:"column",fontSize:78,letterSpacing:-4,lineHeight:1.1}}><span>Your context.</span><span>Every assistant.</span></div><div style={{fontSize:27}}>Shared AI memory. Permissions you control.</div></div>,size);
}
