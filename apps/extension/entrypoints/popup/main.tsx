import { PROTOCOL_VERSION } from "@nodus/protocol";
import { createRoot } from "react-dom/client";

const root = document.getElementById("root");
if (root)
  createRoot(root).render(
    <main>
      <strong>Nodus</strong>
      <p>No agent connected</p>
      <small>Development build · Protocol v{PROTOCOL_VERSION}</small>
    </main>,
  );
