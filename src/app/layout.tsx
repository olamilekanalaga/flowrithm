import "@fontsource-variable/inter";
import "./globals.css";
import type { Metadata } from "next";
import { DemoProvider } from "@/lib/demo";
import { ClientReady } from "@/components/client-ready";

export const metadata: Metadata = {
  title: { default: "SiteFlow · Demonstration", template: "%s · SiteFlow Demo" },
  description: "A fictional, interactive construction operations demonstration.",
  robots: { index: false, follow: false }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en-GB"><body><DemoProvider><ClientReady>{children}</ClientReady></DemoProvider></body></html>;
}
