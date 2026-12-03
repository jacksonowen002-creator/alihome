import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Alihome · Trusted home services in Lagos",
    short_name: "Alihome",
    description: "Request trusted, ID-verified cleaners in Lagos. Free official quotations, protected payments.",
    start_url: "/",
    display: "standalone",
    background_color: "#F7F9FB",
    theme_color: "#0B1F3A",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/brand/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
