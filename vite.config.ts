import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { yanPacks } from "./tools/vite-packs.ts";

/** Production-only CSP: same-origin everything; blob: for cached audio playback. */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self'",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join("; ");

function contentSecurityPolicy(): Plugin {
  return {
    name: "yan-csp",
    apply: "build",
    transformIndexHtml: (html) =>
      html.replace(
        "<meta charset",
        `<meta http-equiv="Content-Security-Policy" content="${CSP}" />\n    <meta charset`,
      ),
  };
}

export default defineConfig({
  base: process.env.YAN_BASE ?? "/",
  build: {
    // Inlined data: URIs would need a looser CSP; keep every asset a same-origin file.
    assetsInlineLimit: 0,
    target: "es2022",
  },
  plugins: [
    react(),
    yanPacks(),
    contentSecurityPolicy(),
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["icons/*.png", "icons/*.svg"],
      manifest: {
        name: "Yán (言)",
        short_name: "Yán",
        description: "Offline language skeletons for routine transactions.",
        lang: "en",
        dir: "ltr",
        display: "standalone",
        orientation: "portrait",
        start_url: ".",
        scope: ".",
        theme_color: "#1f2a44",
        background_color: "#ffffff",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "icons/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{html,js,css,json,mp3,m4a,woff2,png,svg,webmanifest}"],
        navigateFallback: "index.html",
        cleanupOutdatedCaches: true,
      },
    }),
  ],
});
