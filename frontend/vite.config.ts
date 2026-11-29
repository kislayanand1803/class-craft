import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Timetable Studio",
        short_name: "Timetable",
        description: "Smart Timetable & Proxy Manager for Schools & Colleges",
        theme_color: "#0f172a",
        background_color: "#0f172a",
        display: "standalone",
      },
    }),
  ],
});
