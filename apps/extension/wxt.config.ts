import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "wxt";

export default defineConfig({
  manifestVersion: 3,
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: ({ browser }) => ({
    permissions: ["storage", "alarms"],
    ...(browser === "firefox"
      ? {
          browser_specific_settings: {
            gecko: {
              id: "nodus@noturbob.github.io",
              strict_min_version: "140.0",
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
