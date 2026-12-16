import { defineConfig, loadEnv } from "vite";
import { chat } from "./server/chat";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "OPENAI_");

  return {
    server: {
      fs: {
        deny: [
          ".env",
          ".env.*",
          "*.{crt,pem}",
          "**/.git/**",
          "**/.office/**",
          "**/soul.md",
        ],
      },
      watch: { ignored: ["**/.office/**"] },
    },
    plugins: [
      {
        name: "office-chat",
        configureServer(s) {
          s.middlewares.use("/api", chat(env));
        },
        configurePreviewServer(s) {
          s.middlewares.use("/api", chat(env));
        },
      },
    ],
  };
});
