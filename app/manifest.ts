import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return { name: "Membership Portal", short_name: "Membership", description: "Your secure membership portal.", start_url: "/", display: "standalone", background_color: "#f8fafc", theme_color: "#0f172a", icons: [{ src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }, { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" }] };
}
