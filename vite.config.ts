import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vite";

const root = import.meta.dirname;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(root, "client/src"), "@shared": path.resolve(root, "shared") } },
  root: path.resolve(root, "client"),
  build: { outDir: path.resolve(root, "dist/public"), emptyOutDir: true },
});
