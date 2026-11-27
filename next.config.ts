import type { NextConfig } from "next";

// El backend Python (servidor.py) sigue haciendo todo el trabajo pesado: extracción, LaTeX, archivos.
// Next.js solo es la interfaz y reenvía /api y /files al backend, así el navegador ve un único origen.
const BACKEND = process.env.APUNTES_BACKEND ?? "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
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
    return [
      { source: "/api/:path*", destination: `${BACKEND}/api/:path*` },
      { source: "/files/:path*", destination: `${BACKEND}/files/:path*` },
    ];
  },
};

export default nextConfig;
