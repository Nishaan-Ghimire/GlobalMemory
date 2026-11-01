import Image from "next/image";

export function BrandLogo({ size = 44 }: { size?: number }) {
  return <Image className="brand-logo" src="/brand/global-memory-logo.jpg" alt="" width={size} height={size} />;
}
