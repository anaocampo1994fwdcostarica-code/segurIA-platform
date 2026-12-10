import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/global.css";
import "./styles/design-system.css";
import "./styles/fonts.css";
import "./styles/public.css";
import "./styles/auth-preview.css";
import "./styles/private.css";
import "./styles/private-shell.css";
import "./styles/assistant.css";
import "./styles/dashboard.css";
import "./styles/pdf-viewer.css";
import "./styles/file-picker.css";
import "./styles/accessibility.css";
import "./styles/accessibility-scale.css";
import App from "./App";

const rootElement = document.getElementById("root");
if (!rootElement)
  throw new Error("No se encontró el elemento #root en index.html");

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
