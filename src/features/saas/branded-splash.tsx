import Image from "next/image";

export function BrandedSplash({ overlay = false }: { overlay?: boolean }) {
  return <div className={overlay ? "brand-splash brand-splash-overlay" : "brand-splash"} role="status">
    <div className="brand-splash-lockup" aria-hidden="true">
      <Image src="/icons/flowgrithm-192.png" alt="" width={64} height={64} loading="eager" fetchPriority="high" />
      <span>Flowgrithm</span>
    </div>
    <span className="sr-only">Loading Flowgrithm…</span>
  </div>;
}
