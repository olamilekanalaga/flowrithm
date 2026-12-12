import "@fontsource-variable/inter";
import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "Flowgrithm", template: "%s · Flowgrithm" },
  description: "Construction operations and project reconciliation.",
  applicationName: "Flowgrithm",
  icons: {
    icon: "/icons/flowgrithm-192.png",
    apple: { url: "/apple-icon.png", sizes: "180x180", type: "image/png" },
  },
  appleWebApp: {
    capable: true,
    title: "Flowgrithm",
    statusBarStyle: "default",
  },
  other: { "apple-mobile-web-app-capable": "yes" },
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en-GB"><body>{children}</body></html>;
}
