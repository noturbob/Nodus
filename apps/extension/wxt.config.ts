import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "wxt";
import { webOrigin } from "./sites";

const hosted = process.env.NODUS_ORIGIN ?? "";
if (
  hosted &&
  (new URL(hosted).origin !== hosted || !hosted.startsWith("https://"))
)
  throw new Error("NODUS_ORIGIN must be an HTTPS origin");
export default defineConfig({
  manifestVersion: 3,
  vite: () => ({
    plugins: [tailwindcss()],
    define: { __NODUS_ORIGIN__: JSON.stringify(hosted) },
  }),
  manifest: ({ browser, mode }) => ({
    ...(browser === "safari" ? {} : { optional_host_permissions: [webOrigin] }),
    permissions:
      browser === "safari"
        ? ["storage", "alarms", "activeTab", "scripting"]
        : [
            "storage",
            "alarms",
            "activeTab",
            "scripting",
            "notifications",
            "tabGroups",
          ],
    icons: { 128: "nodus.png" },
    ...(browser === "firefox"
      ? {
          content_security_policy: {
            extension_pages:
              "script-src 'self'; object-src 'none';" +
              (mode === "production"
                ? ` connect-src ws://127.0.0.1:8787${hosted ? " " + hosted.replace("https:", "wss:") : ""};`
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
    version: "0.1.0",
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
