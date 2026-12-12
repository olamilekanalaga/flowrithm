import type { MetadataRoute } from "next";
import { isRegistrationReview } from "@/lib/saas/guided-review";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Flowgrithm",
    short_name: "Flowgrithm",
    description: "Construction operations and project reconciliation.",
    start_url: isRegistrationReview() ? "/register" : "/login",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/icons/flowgrithm-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/flowgrithm-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
