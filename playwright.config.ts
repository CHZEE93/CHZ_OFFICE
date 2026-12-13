import { defineConfig } from "@playwright/test";
export default defineConfig({
  use: { channel: "msedge", baseURL: "http://127.0.0.1:5189" },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5189 --strictPort",
    port: 5189,
    env: { OPENAI_API_KEY: "" },
  },
});
