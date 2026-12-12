import Image from "next/image";
import logo from "@/assets/flowrithm.png";

export function BrandedSplash({ overlay = false }: { overlay?: boolean }) {
  return <div className={overlay ? "brand-splash brand-splash-overlay" : "brand-splash"} role="status">
    <Image className="brand-splash-logo" src={logo} alt="Flowgrithm" sizes="(max-width: 342px) 76vw, 260px"
      loading="eager" fetchPriority="high" />
    <span className="sr-only">Loading workspace…</span>
  </div>;
}
