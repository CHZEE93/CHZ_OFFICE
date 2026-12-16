import { defineConfig } from "@playwright/test";
const port = Number(process.env.CHZ_TEST_PORT || 5189);
export default defineConfig({
  use: { channel: "msedge", baseURL: `http://127.0.0.1:${port}` },
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${port} --strictPort`,
    port,
    env: { OPENAI_API_KEY: "" },
  },
});
