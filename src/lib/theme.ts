import { useEffect, useState } from "react";
import { createStore } from "./storage";

export type Mode = "system" | "light" | "dark";

const store = createStore<Mode>("glass-finance:mode:v1", () => "system", (v) => v === "system" || v === "light" || v === "dark");

let sysHandler: (() => void) | null = null;

/** Menerapkan mode ke <html data-theme="light|dark">. Mode "system" mengikuti perangkat dan ikut berubah saat perangkat diganti. */
export function applyMode(m: Mode) {
  const el = document.documentElement;
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  if (sysHandler) mq.removeEventListener("change", sysHandler);
  sysHandler = null;
  if (m === "system") {
    sysHandler = () => el.setAttribute("data-theme", mq.matches ? "dark" : "light");
    sysHandler();
    mq.addEventListener("change", sysHandler);
  } else el.setAttribute("data-theme", m);
}

export const loadMode = () => store.load();

export function useMode(): [Mode, (m: Mode) => void] {
  const [mode, setMode] = useState<Mode>(loadMode);
  useEffect(() => {
    applyMode(mode);
    store.save(mode);
  }, [mode]);
  return [mode, setMode];
}
