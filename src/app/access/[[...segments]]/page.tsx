import { Suspense } from "react";
import { Header } from "@/components/workspace";
import { AccessFeature } from "@/features/access";

export default async function AccessPage({ params }: { params: Promise<{ segments?: string[] }> }) {
  const { segments } = await params;
  return <><Header context="Account access" />
    <main className="access-content">
      <Suspense fallback={<p className="subtle" role="status">Loading account access…</p>}>
        <AccessFeature role="main-manager" view={segments?.join("/") || "login"} />
      </Suspense>
    </main>
  </>;
}
