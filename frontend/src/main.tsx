import "@wailsio/runtime";
import "./styles.css";
import React from "react";
import ReactDOM from "react-dom/client";
import "./i18n";
import App from "./App";
import { TooltipProvider } from "./components/ui/tooltip";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <TooltipProvider delayDuration={300}>
      <App />
    </TooltipProvider>
  </React.StrictMode>,
);
