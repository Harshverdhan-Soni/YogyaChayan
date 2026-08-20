import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Keep Vite's dep-prebundle cache off the project dir so NTFS mount
  // restrictions never block a build.
  cacheDir: "node_modules/.vite",
  // App runs on port 4174 (dev server and preview) so it can run alongside
  // the job-seeker app on 4173 without a port clash.
  server: {
    port: 4174,
    strictPort: true,
  },
  preview: {
    port: 4174,
    strictPort: true,
  },
});
