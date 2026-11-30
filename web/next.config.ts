import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Image Docker légère : serveur Node autonome (voir web/Dockerfile)
  output: "standalone",
  poweredByHeader: false,
  // Développement uniquement : ouvrir le site depuis un téléphone du même réseau
  // (http://<IP du PC>:3000). Sans cela, Next bloque ses scripts et la page reste inerte.
  allowedDevOrigins: ["127.0.0.1", "192.168.*.*", "10.*.*.*"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
