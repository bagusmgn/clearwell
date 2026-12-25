import type { ReactNode } from "react";
import { ChartIcon, HomeIcon, ListIcon, SlidersIcon } from "./Icons";

export type Page = "home" | "tx" | "budget" | "settings" | "send";

const TABS: [Page, string, ReactNode][] = [
  ["home", "Beranda", <HomeIcon key="h" />],
  ["tx", "Transaksi", <ListIcon key="l" />],
  ["budget", "Anggaran", <ChartIcon key="c" />],
  ["settings", "Pengaturan", <SlidersIcon key="s" />],
];

export function TabBar({ page, onChange }: { page: Page; onChange: (p: Page) => void }) {
  return (
    <nav className="tabbar rd-nav glass" aria-label="Navigasi utama" data-tour="tabbar">
      {TABS.map(([p, label, icon]) => (
        <button key={p} className={page === p ? "on" : ""} aria-label={label} title={label} aria-current={page === p ? "page" : undefined} onClick={() => onChange(p)}>
          {icon}
        </button>
      ))}
    </nav>
  );
}
