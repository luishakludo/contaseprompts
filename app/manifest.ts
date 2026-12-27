import type { MetadataRoute } from "next"

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Contas e Prompts",
    short_name: "Contas",
    description: "Organize suas contas, prompts e referências.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#050507",
    theme_color: "#050507",
    lang: "pt-BR",
    icons: [
      { src: "/brand-favicon.png", sizes: "1024x1024", type: "image/png", purpose: "any" },
      { src: "/brand-favicon.png", sizes: "1024x1024", type: "image/png", purpose: "maskable" },
    ],
  }
}
