import type { NextConfig } from "next";

// El backend Python (servidor.py) sigue haciendo todo el trabajo pesado: extracción, LaTeX, archivos.
// Next.js solo es la interfaz y reenvía /api y /files al backend, así el navegador ve un único origen.
const BACKEND = process.env.APUNTES_BACKEND ?? "http://127.0.0.1:8000";

// En Vercel (VERCEL=1 al compilar) no hay backend en el servidor: el navegador habla directamente con
// el backend Python del PC del usuario en 127.0.0.1. Se puede forzar con NEXT_PUBLIC_APUNTES_API.
const PUBLIC_API = process.env.NEXT_PUBLIC_APUNTES_API ?? (process.env.VERCEL ? "http://127.0.0.1:8000" : "");

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APUNTES_API: PUBLIC_API },
  experimental: {
    proxyTimeout: 10 * 60 * 1000, // compilar LaTeX por primera vez puede tardar
  },
  // Tailwind se procesa con el loader de Turbopack (así lo deja configurado create-next-app).
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    if (PUBLIC_API) return [];
    return [
      { source: "/api/:path*", destination: `${BACKEND}/api/:path*` },
      { source: "/files/:path*", destination: `${BACKEND}/files/:path*` },
    ];
  },
};

export default nextConfig;
