import { defineConfig, loadEnv } from "vite";
import { chat } from "./server/chat";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "OPENAI_");
  const handler = chat(env);
  return {
    plugins: [
      {
        name: "office-chat",
        configureServer(s) {
          s.middlewares.use("/api/chat", handler);
        },
        configurePreviewServer(s) {
          s.middlewares.use("/api/chat", handler);
        },
      },
    ],
  };
});
