import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const alt = "GlobalMemory — Github for AI memories";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const logo = await readFile(join(process.cwd(), "public/brand/global-memory-logo.jpg"));
  return new ImageResponse(
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: "100%", height: "100%", background: "#f3f8ff", color: "#142e50", padding: 64 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
        {/* ImageResponse renders embedded image bytes without a remote fetch. */}
        <img src={`data:image/jpeg;base64,${logo.toString("base64")}`} alt="" width={100} height={100} style={{ borderRadius: 22 }} />
        <span style={{ fontSize: 36 }}>GlobalMemory</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", fontSize: 78, letterSpacing: -4, lineHeight: 1.1 }}><span>Your context.</span><span style={{ color: "#0062cc" }}>Every assistant.</span></div>
      <div style={{ fontSize: 31, color: "#0062cc" }}>Github for AI memories</div>
    </div>, size,
  );
}
