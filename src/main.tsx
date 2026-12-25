import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { applyMode, loadMode } from "./lib/theme";
import "./styles.css";

document.documentElement.classList.add("rd"); // redesign "Overview"

applyMode(loadMode()); // terapkan mode sebelum render pertama agar tidak berkedip

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Service worker hanya aktif di build produksi (butuh HTTPS atau localhost)
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  });
}
