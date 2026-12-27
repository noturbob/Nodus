import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "wxt";

export default defineConfig({
  manifestVersion: 3,
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: ({ browser, mode }) => ({
    permissions:
      browser === "safari"
        ? ["storage", "alarms", "activeTab", "scripting"]
        : ["storage", "alarms", "activeTab", "scripting", "notifications"],
    icons: { 128: "nodus.png" },
    ...(browser === "firefox"
      ? {
          content_security_policy: {
            extension_pages:
              "script-src 'self'; object-src 'none';" +
              (mode === "production"
                ? " connect-src ws://127.0.0.1:8787;"
                : ""),
          },
          browser_specific_settings: {
            gecko: {
              id: "nodus@noturbob.github.io",
              strict_min_version: "140.0",
              data_collection_permissions: { required: ["websiteContent"] },
            },
          },
        }
      : browser === "safari"
        ? {}
        : { minimum_chrome_version: "116" }),
    name: "Nodus",
    version: "0.0.1",
    description: "Connect AI agents to a browser tab you choose.",
  }),
  hooks: {
    "build:manifestGenerated"(wxt, manifest) {
      if (manifest.sidebar_action)
        manifest.sidebar_action.open_at_install = false;
      if (wxt.config.browser === "safari") {
        delete manifest.side_panel;
        manifest.permissions = manifest.permissions?.filter(
          (p) => p !== "sidePanel",
        );
        manifest.background = { scripts: ["background.js"], persistent: false };
      }
    },
  },
});
