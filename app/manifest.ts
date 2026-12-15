import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SmartFarm | Smart Irrigation",
    short_name: "SmartFarm",
    description: "Monitor farm fields, soil moisture, and irrigation guidance.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#F7F1E3",
    theme_color: "#0F2A1D",
    icons: [
      {
        src: "/icons/plant.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icons/plant-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/plant-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
