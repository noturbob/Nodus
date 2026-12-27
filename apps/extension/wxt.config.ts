import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "wxt";
export default defineConfig({
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: {
    permissions: ["storage", "sidePanel", "alarms"],
    minimum_chrome_version: "116",
    name: "Nodus",
    version: "0.0.1",
    description: "Connect AI agents to a browser tab you choose.",
  },
});
