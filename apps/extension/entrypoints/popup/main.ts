import { PROTOCOL_VERSION } from "@nodus/protocol";
import "./style.css";

const version = document.querySelector("#protocol");
if (version) version.textContent = String(PROTOCOL_VERSION);
