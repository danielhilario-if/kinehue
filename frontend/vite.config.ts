import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Em desenvolvimento (npm run dev) as chamadas /api vão para o Django em :8000.
// O build vai para backend/webui, que é versionado no repositório: quem instala pelo pip não precisa do Node.
export default defineConfig({
  plugins: [react()],
  build: { outDir: "../backend/webui", emptyOutDir: true },
  server: { proxy: { "/api": "http://127.0.0.1:8000" } },
});
