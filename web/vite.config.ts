import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      registerType: "autoUpdate",
      includeAssets: ["icon-192.png", "icon-512.png"],
      manifest: {
        name: "Dinachari",
        short_name: "Dinachari",
        description: "Personal routine, nutrition, and daily tracking PWA",
        theme_color: "#0f766e",
        background_color: "#f6f8f7",
        display: "standalone",
        start_url: "/",
        scope: "/",
        icons: [
          {
            src: "/icon-192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
        shortcuts: [
          {
            name: "Log meal",
            short_name: "Log meal",
            description: "Open the meal logger right away",
            url: "/meals?action=log",
            icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }],
          },
          {
            name: "+250 ml water",
            short_name: "+250 ml",
            description: "Quick-log a 250 ml glass of water",
            url: "/app?quickWater=250",
            icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }],
          },
          {
            name: "Daily check-in",
            short_name: "Check-in",
            description: "Log today's energy, appetite, and wellness",
            url: "/health?tab=checkin",
            icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }],
          },
          {
            name: "Log workout",
            short_name: "Workout",
            description: "Start logging a workout session",
            url: "/workouts?action=log",
            icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }],
          },
        ],
      },
      injectManifest: {
        // Only precache the tiny app shell + PWA icons (~20 KB).
        // Hashed JS/CSS route chunks under /assets/ are cached on demand by sw.ts
        // so first visit on mobile networks does not download all 40+ chunks upfront.
        globPatterns: ["index.html", "manifest.webmanifest", "icon-*.png"],
      },
    }),
  ],
  server: {
    host: "0.0.0.0",
    port: 3000,
    allowedHosts: true,
    proxy: {
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/recharts") || id.includes("node_modules/d3-")) {
            return "vendor-charts";
          }
          if (id.includes("node_modules/lucide-react")) {
            return "vendor-icons";
          }
          if (
            id.includes("node_modules/react/") ||
            id.includes("node_modules/react-dom/") ||
            id.includes("node_modules/react-router")
          ) {
            return "vendor-react";
          }
          return undefined;
        },
      },
    },
  },
});
