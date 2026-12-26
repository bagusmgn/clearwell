import { useEffect, useMemo, useReducer, useState } from "react";
import type { Budgets, Categories, LastUsed, Recurring, ReimburseStatus, Transaction, Transfer, TxType, Wallet } from "./types";
import { backupStorage, budgetStorage, categoryStorage, hideStorage, goalStorage, lastStorage, ocrStorage, tourStorage, onboardStorage, recurringStorage, transferStorage, txStorage, walletStorage } from "./lib/storage";
import { fmtDate, icon, monthLabel, monthTrend, parseBackup, rp, runRecurring, shiftMonth, sortTx, summarize, today, walletBalances, walletIdOf } from "./lib/domain";
import type { QuickResult } from "./lib/quick";
import { frequentTx, type Frequent } from "./lib/frequent";
import { useMode, type Mode } from "./lib/theme";
import { Donut, PALETTE, Trend } from "./components/Charts";
import { BudgetForm, DataSheet, RecForm, TxForm } from "./components/Sheets";
import { CategorySheet, TransferSheet, WalletSheet } from "./components/Manage";
import { QuickAdd } from "./components/QuickAdd";
import { TabBar, type Page } from "./components/TabBar";
import { SendPage } from "./components/SendPage";
import { claimerStorage } from "./lib/storage";
import { EyeIcon } from "./components/Icons";
import { ExportSheet, ReimburseSheet } from "./components/Export";
import { ReminderCard, WeeklyCard, ForecastCard, GoalsCard, GoalSheet } from "./components/HomeCards";
import { Tour, TOUR_STEPS } from "./components/Tour";
import { FeaturesSheet } from "./components/Features";
import { STATUS_TAG } from "./lib/csv";
import { Onboarding } from "./components/Onboarding";
import { usePwaInstall } from "./lib/pwa";
import { Lightbox, UsedProofs } from "./components/Proof";
import { gcImages } from "./lib/images";

type Action =
  | { type: "add"; tx: Transaction }
  | { type: "remove"; id: number }
  | { type: "update"; tx: Transaction }
  | { type: "replace"; list: Transaction[] };

function reducer(s: Transaction[], a: Action): Transaction[] {
  switch (a.type) {
    case "add": return sortTx([a.tx, ...s]);
    case "remove": return s.filter((t) => t.id !== a.id);
    case "update": return sortTx(s.map((t) => (t.id === a.tx.id ? a.tx : t)));
    case "replace": return sortTx(a.list);
  }
}

// Dihitung sekali saat start (aman untuk StrictMode): transaksi berulang yang jatuh tempo langsung dibuat.
function boot() {
  const r = runRecurring(recurringStorage.load(), today());
  return { tx: sortTx([...r.txs, ...txStorage.load()]), recs: r.recs };
}

function loadLast(): LastUsed {
  const l = lastStorage.load();
  return { type: l.type === "income" ? "income" : "expense", category: l.category && typeof l.category === "object" ? l.category : {}, walletId: l.walletId };
}

type Sheet = null | "tx" | "budget" | "rec" | "data" | "cats" | "wallets" | "transfer" | "export" | "reimburse" | "features";
type Toast = { text: string; label: string; run: () => void };

export default function App() {
  const [init] = useState(boot);
  const [tx, dispatch] = useReducer(reducer, init.tx);
  const [budgets, setBudgets] = useState<Budgets>(() => budgetStorage.load());
  const [recs, setRecs] = useState<Recurring[]>(init.recs);
  const [cats, setCats] = useState<Categories>(() => categoryStorage.load());
  const [wallets, setWallets] = useState<Wallet[]>(() => walletStorage.load());
  const [transfers, setTransfers] = useState<Transfer[]>(() => transferStorage.load());
  const [hidden, setHidden] = useState(() => hideStorage.load());
  const [ocrOn, setOcrOn] = useState(() => ocrStorage.load());
  const [last, setLast] = useState<LastUsed>(loadLast);
  const [mode, setMode] = useMode();
  const isDark = mode === "dark" || (mode === "system" && typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const [goals, setGoals] = useState(() => goalStorage.load());
  const [goalSheet, setGoalSheet] = useState<null | { mode: "new" } | { mode: "deposit"; id: number }>(null);
  const [fabOpen, setFabOpen] = useState(false);
  const [claimer, setClaimer] = useState<string>(() => claimerStorage.load());
  const pwa = usePwaInstall();
  const [backup, setBackup] = useState<{ last: number | null; snooze: number }>(() => {
    const b = backupStorage.load();
    return { last: typeof b.last === "number" ? b.last : null, snooze: typeof b.snooze === "number" ? b.snooze : 0 };
  });
  // panduan awal hanya untuk pengguna baru (belum ada transaksi dan belum pernah selesai/lewati)
  const [onboard, setOnboard] = useState(() => !onboardStorage.load() && init.tx.length === 0);

  const [page, setPage] = useState<Page>("home");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [prefill, setPrefill] = useState<Partial<Transaction> | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [lightbox, setLightbox] = useState<{ ids: string[]; index: number } | null>(null);
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [filter, setFilter] = useState<"all" | TxType | "reimburse">("all");
  const [tour, setTour] = useState(false);
  const [q, setQ] = useState("");

  useEffect(() => txStorage.save(tx), [tx]);
  useEffect(() => budgetStorage.save(budgets), [budgets]);
  useEffect(() => recurringStorage.save(recs), [recs]);
  useEffect(() => categoryStorage.save(cats), [cats]);
  useEffect(() => walletStorage.save(wallets), [wallets]);
  useEffect(() => transferStorage.save(transfers), [transfers]);
  useEffect(() => hideStorage.save(hidden), [hidden]);
  useEffect(() => ocrStorage.save(ocrOn), [ocrOn]);
  useEffect(() => lastStorage.save(last), [last]);
  useEffect(() => goalStorage.save(goals), [goals]);
  useEffect(() => { if (!onboard) onboardStorage.save(true); }, [onboard]);
  useEffect(() => backupStorage.save(backup), [backup]);
  // Bersihkan gambar bukti yang tidak lagi dirujuk transaksi/transfer (ada masa tenggang 1 jam)
  useEffect(() => {
    const id = setTimeout(() => {
      const ref = new Set<string>();
      tx.forEach((t) => t.proofs?.forEach((p) => ref.add(p)));
      transfers.forEach((t) => t.proofs?.forEach((p) => ref.add(p)));
      gcImages(ref).catch(() => {});
    }, 3000);
    return () => clearTimeout(id);
  }, [tx, transfers]);
  useEffect(() => {
    // pintasan "Tambah transaksi" dari ikon di layar utama (?add=1)
    if (new URLSearchParams(window.location.search).get("add")) {
      setSheet("tx");
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(id);
  }, [toast]);

  /* ---------- data turunan ---------- */
  const td = today();
  const mk = td.slice(0, 7);
  const cur = useMemo(() => summarize(tx, mk), [tx, mk]); // bulan berjalan (Beranda)
  const sel = useMemo(() => summarize(tx, month), [tx, month]); // bulan terpilih (Transaksi, Anggaran)
  const trend = useMemo(() => monthTrend(tx, month), [tx, month]);
  const last7 = useMemo(() => {
    const days = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
    return Array.from({ length: 7 }, (_, k) => {
      const d = new Date(); d.setDate(d.getDate() - (6 - k));
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const v = tx.filter((t) => t.type === "expense" && t.date === iso).reduce((x, t) => x + t.amount, 0);
      return { l: days[d.getDay()], v };
    });
  }, [tx]);
  const last7Max = Math.max(1, ...last7.map((d) => d.v));

  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const ago = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
  const todayCount = tx.filter((t) => t.date === today()).length;
  const yesterdayTx = tx.filter((t) => t.date === ago(1));
  const week = useMemo(() => {
    const thisWeek = tx.filter((t) => t.type === "expense" && t.date >= ago(6) && t.date <= today()).reduce((x, t) => x + t.amount, 0);
    const lastWeek = tx.filter((t) => t.type === "expense" && t.date >= ago(13) && t.date <= ago(7)).reduce((x, t) => x + t.amount, 0);
    const cat = (from: string, to: string) => {
      const m: Record<string, number> = {};
      tx.filter((t) => t.type === "expense" && t.date >= from && t.date <= to).forEach((t) => (m[t.category] = (m[t.category] ?? 0) + t.amount));
      return m;
    };
    const a = cat(ago(6), today()), b = cat(ago(13), ago(7));
    let topCat: string | undefined, topDelta = 0;
    Object.keys({ ...a, ...b }).forEach((c) => { const d = (a[c] ?? 0) - (b[c] ?? 0); if (Math.abs(d) > Math.abs(topDelta)) { topDelta = d; topCat = c; } });
    return { thisWeek, lastWeek, topCat, topDelta: topCat ? topDelta : undefined };
  }, [tx]);
  const avgByCat = useMemo(() => {
    const from = ago(90), m: Record<string, { s: number; n: number }> = {};
    tx.filter((t) => t.type === "expense" && t.date >= from).forEach((t) => { const e = (m[t.category] ??= { s: 0, n: 0 }); e.s += t.amount; e.n += 1; });
    const out: Record<string, number> = {};
    Object.entries(m).forEach(([c, v]) => { if (v.n >= 3) out[c] = v.s / v.n; });
    return out;
  }, [tx]);
  const selItems = Object.entries(sel.monthExp).sort((a, b) => b[1] - a[1]);
  const selTotal = selItems.reduce((sum, [, v]) => sum + v, 0);
  const budgetList = Object.entries(budgets);
  const totalBudget = budgetList.reduce((sum, [, b]) => sum + b, 0);
  const selSpent = budgetList.reduce((sum, [c]) => sum + (sel.monthExp[c] ?? 0), 0);
  const selRatio = totalBudget > 0 ? selSpent / totalBudget : 0;
  const warns = budgetList.filter(([c, b]) => (cur.monthExp[c] ?? 0) / b >= 0.8);

  const balances = useMemo(() => walletBalances(wallets, tx, transfers), [wallets, tx, transfers]);
  const totalBalance = Object.values(balances).reduce((a, b) => a + b, 0);
  const frequent = useMemo(() => frequentTx(tx, td), [tx, td]); // chip "Biasa"
  const usage = useMemo(() => {
    const m: Record<string, number> = {};
    tx.forEach((t) => { const k = `${t.type}:${t.category}`; m[k] = (m[k] ?? 0) + 1; });
    return m;
  }, [tx]);
  const used = useMemo(() => {
    const u = new Set<number>();
    tx.forEach((t) => u.add(walletIdOf(t, wallets)));
    recs.forEach((r) => u.add(walletIdOf(r, wallets)));
    transfers.forEach((t) => { u.add(t.from); u.add(t.to); });
    return u;
  }, [tx, recs, transfers, wallets]);

  // Lampiran yang sudah dipakai transaksi/transfer (untuk peringatan file dobel)
  const usedProofs = useMemo(() => {
    const u = new Set<string>();
    tx.forEach((t) => t.proofs?.forEach((p) => u.add(p)));
    transfers.forEach((t) => t.proofs?.forEach((p) => u.add(p)));
    return u;
  }, [tx, transfers]);

  // Batas harian: sisa anggaran bulan ini dibagi sisa hari (termasuk hari ini)
  const now = new Date();
  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;
  const curSpent = budgetList.reduce((sum, [c]) => sum + (cur.monthExp[c] ?? 0), 0);
  const todaySpent = tx.filter((t) => t.type === "expense" && t.date === td && budgets[t.category] !== undefined).reduce((sum, t) => sum + t.amount, 0);
  const remaining = totalBudget - curSpent;
  const allowance = (remaining + todaySpent) / daysLeft;
  const leftToday = allowance - todaySpent;
  const dayRatio = allowance > 0 ? todaySpent / allowance : todaySpent > 0 ? 2 : 0;
  const forecast = useMemo(() => {
    const net = tx.filter((t) => t.date >= ago(29) && t.date <= today()).reduce((x, t) => x + (t.type === "income" ? t.amount : -t.amount), 0);
    return totalBalance + (net / 30) * daysLeft;
  }, [tx, totalBalance, daysLeft]);

  // Tagihan mendatang: transaksi berulang (pengeluaran) yang jatuh tempo dalam 7 hari ke depan.
  // Yang tanggalnya sudah lewat/hari ini sudah tercatat otomatis, jadi jatuh tempo berikutnya bulan depan.
  const dn = now.getDate();
  const dimNow = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const upcoming = recs
    .filter((r) => r.type === "expense")
    .map((r) => {
      const inDays = r.day > dn ? r.day - dn : dimNow - dn + r.day;
      return { r, inDays, date: new Date(now.getFullYear(), now.getMonth(), dn + inDays) };
    })
    .filter((u) => u.inDays <= 7)
    .sort((a, b) => a.inDays - b.inDays);

  /* ---------- helper ---------- */
  const money = (n: number) => (hidden ? "Rp ••••••" : rp(n));
  const wName = (id: number) => wallets.find((w) => w.id === id)?.name ?? "?";
  const go = (p: Page) => { setPage(p); window.scrollTo({ top: 0 }); };
  const close = () => { setSheet(null); setEditing(null); setPrefill(null); };
  const notify = (text: string, run: () => void) => setToast({ text, label: "Urungkan", run });
  const sign = (t: { type: TxType }) => (t.type === "income" ? "+" : "−");

  const addMany = (list: Transaction[]) => {
    list.forEach((t) => dispatch({ type: "add", tx: t }));
    const lt = list[list.length - 1];
    setLast((l) => ({ type: lt.type, category: { ...l.category, [lt.type]: lt.category }, walletId: lt.walletId }));
    const net = list.reduce((sum, t) => sum + (t.type === "income" ? t.amount : -t.amount), 0);
    const text =
      list.length === 1
        ? `Tercatat: ${lt.note || lt.category} ${sign(lt)}${rp(lt.amount)}`
        : `Tercatat ${list.length} transaksi (${net < 0 ? "−" : "+"}${rp(Math.abs(net))})`;
    notify(text, () => list.forEach((t) => dispatch({ type: "remove", id: t.id })));
  };
  const addTx = (t: Transaction) => addMany([t]);
  const saveTx = (t: Transaction) => (editing ? dispatch({ type: "update", tx: t }) : addTx(t));
  const removeTx = (t: Transaction) => {
    dispatch({ type: "remove", id: t.id });
    notify("Transaksi dihapus", () => dispatch({ type: "add", tx: t }));
  };
  const repeatTx = (t: Transaction) => addTx({ ...t, id: Date.now(), date: td, proofs: undefined });
  const quickAdd = (items: QuickResult[], proofs: string[]) =>
    addMany(
      items.map((r, i) => ({
        id: Date.now() + i,
        type: r.type,
        amount: r.amount,
        category: r.category,
        note: r.note,
        date: r.date,
        walletId: r.walletId ?? wallets[0].id,
        proofs: proofs.length ? proofs : undefined,
        reimburse: r.type === "expense" && r.reimburse ? ("open" as const) : undefined,
      })),
    );
  // chip "Biasa": catat ulang transaksi yang sering terjadi, bertanggal hari ini
  const repeatFrequent = (f: Frequent) =>
    addMany([{ id: Date.now(), type: f.type, amount: f.amount, category: f.category, note: f.note, date: td, walletId: f.walletId ?? wallets[0].id }]);
  const quickDetail = (r: QuickResult, proofs: string[]) => {
    setPrefill({ type: r.type, amount: r.amount || undefined, category: r.category, note: r.note, date: r.date, walletId: r.walletId, proofs, reimburse: r.reimburse ? "open" : undefined });
    setSheet("tx");
  };

  const setReimburseStatus = (ids: number[], st: ReimburseStatus | undefined) =>
    tx.filter((t) => ids.includes(t.id)).forEach((t) => dispatch({ type: "update", tx: { ...t, reimburse: st } }));

  const getJson = () => JSON.stringify({ version: 1, tx, budgets, recurring: recs, categories: cats, wallets, transfers }, null, 2);
  const doImport = (raw: unknown) => {
    const b = parseBackup(raw);
    dispatch({ type: "replace", list: b.tx });
    if (b.budgets) setBudgets(b.budgets);
    if (b.recurring) setRecs(b.recurring);
    if (b.categories) setCats(b.categories);
    if (b.wallets) setWallets(b.wallets);
    if (b.transfers) setTransfers(b.transfers);
    return b.tx.length;
  };

  /* ---------- potongan UI ---------- */
  const monthNav = (
    <div className="mnav glass">
      <button aria-label="Bulan sebelumnya" onClick={() => setMonth((m) => shiftMonth(m, -1))}>◀</button>
      <b>{monthLabel(month)}</b>
      <button aria-label="Bulan berikutnya" disabled={month >= mk} onClick={() => setMonth((m) => shiftMonth(m, 1))}>▶</button>
    </div>
  );

  const txRow = (t: Transaction, withRepeat = false) => (
    <div className="tx" key={t.id} onClick={() => setEditing(t)}>
      <div className="ic">{icon(cats, t.type, t.category)}</div>
      <div className="m">
        <b>{t.note || t.category}</b>
        <span>{t.category} · {fmtDate(t.date)}{wallets.length > 1 ? ` · ${wName(walletIdOf(t, wallets))}` : ""}{t.reimburse ? ` · ${STATUS_TAG[t.reimburse]}` : ""}</span>
      </div>
      <div className={`amt ${t.type === "income" ? "inc" : "exp"}`}>{sign(t)}{rp(t.amount)}</div>
      {t.proofs?.length ? (
        <button className="rep" aria-label="Lihat bukti" title="Lihat bukti" onClick={(e) => { e.stopPropagation(); setLightbox({ ids: t.proofs ?? [], index: 0 }); }}>📎</button>
      ) : null}
      {withRepeat && (
        <button className="rep" aria-label="Catat ulang hari ini" title="Catat ulang hari ini" onClick={(e) => { e.stopPropagation(); repeatTx(t); }}>↻</button>
      )}
      <button className="del" aria-label="Hapus" onClick={(e) => { e.stopPropagation(); removeTx(t); }}>✕</button>
    </div>
  );

  const remainingNote =
    remaining + todaySpent <= 0
      ? "Anggaran bulan ini sudah habis."
      : leftToday < 0
        ? `Melebihi batas harian ${money(Math.round(-leftToday))} · sisa ${daysLeft} hari`
        : `Batas harian ${money(Math.round(allowance))} · terpakai ${money(todaySpent)} · sisa ${daysLeft} hari`;

  const fabVisible = page === "home" || page === "tx";

  // Pengingat cadangan: >30 hari sejak backup terakhir, atau belum pernah backup padahal sudah >=10 transaksi
  const DAY = 86_400_000;
  const nowMs = Date.now();
  const needBackup = tx.length > 0 && nowMs > backup.snooze && (backup.last === null ? tx.length >= 10 : nowMs - backup.last > 30 * DAY);
  const backupText =
    backup.last === null
      ? "Datamu belum pernah dicadangkan."
      : `Terakhir dicadangkan ${Math.floor((nowMs - backup.last) / DAY)} hari lalu.`;

  return (
    <UsedProofs.Provider value={usedProofs}>
      {page === "home" && (
        <>
          <header className="rd-top">
            <div className="rd-brand"><span className="rd-logo">C</span>Clearwell</div>
            <div className="rd-tools">
              <button className="rd-menu" aria-label={isDark ? "Ganti ke mode terang" : "Ganti ke mode gelap"} title={isDark ? "Mode terang" : "Mode gelap"} onClick={() => setMode(isDark ? "light" : "dark")}>{isDark ? "☀" : "☾"}</button>
              <button className="rd-menu" aria-label="Pengaturan" onClick={() => go("settings")}>☰</button>
            </div>
          </header>
          <h1 className="rd-title">Overview</h1>
          <div className="rd-sub">Diperbarui {new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}</div>
          <QuickAdd
            cats={cats}
            wallets={wallets}
            last={last}
            budgets={budgets}
            monthSpent={cur.monthExp}
            monthKey={mk}
            frequent={frequent}
            onAdd={quickAdd}
            onDetail={quickDetail}
            onRepeat={repeatFrequent}
            ocrEnabled={ocrOn}
          />

          {needBackup && (
            <div className="warn glass">
              <div>💾 {backupText} Data hanya tersimpan di browser ini.</div>
              <div className="chips">
                <button className="chip sm" onClick={() => setSheet("data")}>Cadangkan sekarang</button>
                <button className="chip sm" onClick={() => setBackup((b) => ({ ...b, snooze: Date.now() + 7 * DAY }))}>Ingatkan nanti</button>
              </div>
            </div>
          )}

          {warns.length > 0 && (
            <div className="warn glass">
              {warns.map(([c, b]) => {
                const p = Math.round(((cur.monthExp[c] ?? 0) / b) * 100);
                return <div key={c}>{p > 100 ? "🚨" : "⚠️"} {c}: {p}% dari anggaran terpakai</div>;
              })}
            </div>
          )}

          <div className="rg-balance glass" data-tour="hero">
            <div className="rg-label">Saldo kamu <button className="rg-eye" aria-label={hidden ? "Tampilkan nominal" : "Sembunyikan nominal"} aria-pressed={hidden} onClick={() => setHidden((h) => !h)}><EyeIcon off={hidden} /></button></div>
            <div className="rg-amount">{money(totalBalance)}</div>
            <div className="rg-delta">{money(cur.inc - cur.exp)} bulan ini</div>
          </div>

          <div className="rg-chart glass">
            <div className="rg-chart-top"><span>Pengeluaran 7 hari terakhir</span><b>{rp(last7.reduce((x, d) => x + d.v, 0))}</b></div>
            <div className="rg-bars">
              {last7.map((d, i) => (
                <div key={i} className="rg-col">
                  <div className={`rg-bar${i === last7.length - 1 ? " on" : ""}`} style={{ height: `${Math.max(6, Math.round((d.v / last7Max) * 100))}%` }} title={rp(d.v)} />
                  <span>{d.l}</span>
                </div>
              ))}
            </div>
          </div>

          {todayCount === 0 && tx.length > 0 && (
            <ReminderCard onAdd={() => setSheet("tx")} yesterdayCount={yesterdayTx.length} onRepeatYesterday={() => addMany(yesterdayTx.map((t) => ({ ...t, id: Date.now() + Math.random(), date: today() })))} />
          )}
          {tx.length > 0 && <WeeklyCard info={week} />}
          {tx.length > 0 && <ForecastCard balance={totalBalance} forecast={forecast} daysLeft={daysLeft} />}
          <GoalsCard goals={goals} onNew={() => setGoalSheet({ mode: "new" })} onSave={(id) => setGoalSheet({ mode: "deposit", id })} />

          {budgetList.length === 0 ? (
            <div className="sec glass" data-tour="daily">
              <div className="hd"><h2>Batas harian</h2><button className="lnk" onClick={() => go("budget")}>Atur anggaran</button></div>
              <div className="lbl">Tetapkan anggaran bulanan untuk melihat berapa yang boleh dihabiskan setiap hari.</div>
            </div>
          ) : (
            <div className="sec glass daily" data-tour="daily">
              <div className="lbl">Boleh dihabiskan hari ini</div>
              <div className="big" style={leftToday < 0 ? { color: "var(--exp)" } : undefined}>{money(Math.max(0, Math.round(leftToday)))}</div>
              <div className="bar">
                <i style={{ width: `${Math.min(100, Math.round(dayRatio * 100))}%`, background: dayRatio > 1 ? "var(--exp)" : dayRatio >= 0.8 ? "#ffb020" : "var(--acc)" }} />
              </div>
              <div className="lbl" style={{ marginTop: 6 }}>{remainingNote}</div>
            </div>
          )}

          {upcoming.length > 0 && (
            <div className="sec glass">
              <div className="hd"><h2>Tagihan mendatang</h2></div>
              {upcoming.map(({ r, inDays, date }) => (
                <div className="tx" key={r.id} style={{ cursor: "default" }}>
                  <div className="ic">{icon(cats, r.type, r.category)}</div>
                  <div className="m">
                    <b>{r.note || r.category}</b>
                    <span>{inDays === 1 ? "Besok" : `${inDays} hari lagi`} · {date.toLocaleDateString("id-ID", { day: "numeric", month: "short" })}</span>
                  </div>
                  <div className="amt exp">{money(r.amount)}</div>
                </div>
              ))}
            </div>
          )}

          {wallets.length > 1 && (
            <div className="sec glass">
              <div className="hd">
                <h2>Dompet</h2>
                <button className="lnk" onClick={() => setSheet("transfer")}>Transfer</button>
              </div>
              {wallets.map((w) => (
                <div className="mrow" key={w.id}><span>{w.icon} {w.name}</span><b>{money(balances[w.id] ?? 0)}</b></div>
              ))}
            </div>
          )}

          <div className="sec glass">
            <div className="hd"><h2>Terbaru</h2>{tx.length > 5 && <button className="lnk" onClick={() => go("tx")}>Lihat semua</button>}</div>
            {tx.length === 0 ? (
              <div className="empty">Belum ada transaksi. Ketik di kolom catat cepat, misalnya “kopi 20rb”, atau tekan +.</div>
            ) : (
              tx.slice(0, 5).map((t) => txRow(t, true))
            )}
          </div>
        </>
      )}

      {page === "tx" && (
        <>
          <h1 className="rd-title">Transaksi</h1>
          {monthNav}
          <div className="row" style={{ marginBottom: 14 }}>
            <div className="mini"><span className="lbl">Pemasukan</span><b className="inc">{money(sel.inc)}</b></div>
            <div className="mini"><span className="lbl">Pengeluaran</span><b className="exp">{money(sel.exp)}</b></div>
          </div>
          <div className="sec glass" data-tour="tx-card">
            <input className="search" type="search" placeholder="Cari catatan atau kategori" aria-label="Cari transaksi" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="seg">
              {([["all", "Semua"], ["income", "Masuk"], ["expense", "Keluar"], ["reimburse", "Reimburse"]] as const).map(([k, l]) => (
                <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{l}</button>
              ))}
            </div>
            {(() => {
              const needle = q.trim().toLowerCase();
              const list = tx.filter(
                (t) =>
                  t.date.slice(0, 7) === month &&
                  (filter === "all" || (filter === "reimburse" ? !!t.reimburse : t.type === filter)) &&
                  (!needle || `${t.note} ${t.category}`.toLowerCase().includes(needle)),
              );
              return list.length === 0 ? (
                <div className="empty">{needle ? "Tidak ada transaksi yang cocok." : "Belum ada transaksi di bulan ini. Tekan + untuk mulai mencatat."}</div>
              ) : (
                list.map((t) => txRow(t))
              );
            })()}
          </div>
        </>
      )}

      {page === "budget" && (
        <>
          <h1 className="rd-title">Anggaran</h1>
          {monthNav}
          <div className="sec glass" data-tour="budget">
            <div className="hd"><h2>Anggaran bulanan</h2><button className="lnk" onClick={() => setSheet("budget")}>Atur</button></div>
            {budgetList.length > 0 && (
              <div className="mini" style={{ marginBottom: 14 }}>
                <div className="top" style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
                  <b>Total anggaran</b>
                  <span style={selRatio > 1 ? { color: "var(--exp)" } : undefined}>{rp(selSpent)} / {rp(totalBudget)}</span>
                </div>
                <div className="bar">
                  <i style={{ width: `${Math.min(100, Math.round(selRatio * 100))}%`, background: selRatio > 1 ? "var(--exp)" : selRatio >= 0.8 ? "#ffb020" : "var(--acc)" }} />
                </div>
                <div className="lbl" style={{ marginTop: 4 }}>
                  {selRatio > 1 ? `Melebihi ${rp(selSpent - totalBudget)}` : `Sisa ${rp(totalBudget - selSpent)}`} · {Math.round(selRatio * 100)}% terpakai
                </div>
              </div>
            )}
            {budgetList.length === 0 ? (
              <div className="empty">Belum ada anggaran. Tekan Atur untuk menetapkan batas per kategori.</div>
            ) : (
              budgetList.map(([c, b]) => {
                const s = sel.monthExp[c] ?? 0;
                const p = s / b;
                return (
                  <div className="cat" key={c}>
                    <div className="top">
                      <span>{icon(cats, "expense", c)} {c}</span>
                      <span style={p > 1 ? { color: "var(--exp)" } : undefined}>{rp(s)} / {rp(b)}</span>
                    </div>
                    <div className="bar"><i style={{ width: `${Math.min(100, Math.round(p * 100))}%`, background: p > 1 ? "var(--exp)" : p >= 0.8 ? "#ffb020" : "var(--acc)" }} /></div>
                    <div className="lbl" style={{ marginTop: 4 }}>{p > 1 ? `Melebihi ${rp(s - b)}` : `Sisa ${rp(b - s)}`}</div>
                  </div>
                );
              })
            )}
          </div>

          {selItems.length > 0 && (
            <div className="sec glass">
              <h2>Komposisi pengeluaran</h2>
              <div className="dn">
                <Donut items={selItems} total={selTotal} />
                <div className="lg">
                  {selItems.map(([c, v], i) => (
                    <div key={c}><i style={{ background: PALETTE[i % PALETTE.length] }} />{c} {Math.round((v / selTotal) * 100)}%</div>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="sec glass">
            <h2>Tren 6 bulan</h2>
            <div className="legend"><span className="inc">● Masuk</span><span className="exp">● Keluar</span></div>
            <Trend data={trend} />
          </div>
        </>
      )}

      {page === "send" && (
        <SendPage
          cats={cats}
          wallets={wallets}
          balances={balances}
          onSend={(t) => addTx(t)}
          onBack={() => go("home")}
        />
      )}

      {page === "settings" && (
        <>
          <h1 className="rd-title">Pengaturan</h1>

          <div className="pf glass">
            <span className="pf-av">{(claimer || "K").trim()[0]?.toUpperCase()}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <input className="pf-name" aria-label="Nama profil" placeholder="Nama kamu" value={claimer} onChange={(e) => { setClaimer(e.target.value); claimerStorage.save(e.target.value); }} />
              <div className="lbl">{wallets.length} dompet · {tx.length} transaksi</div>
            </div>
          </div>

          {!pwa.installed && (
            <div className="sec glass">
              <div className="hd"><h2>Pasang aplikasi</h2>{pwa.canInstall && <button className="lnk" onClick={pwa.install}>Pasang</button>}</div>
              <div className="lbl">
                {pwa.canInstall
                  ? "Pasang Clearwell ke layar utama agar terbuka seperti aplikasi dan bisa dipakai offline."
                  : pwa.ios
                    ? "Di iPhone atau iPad: ketuk tombol Bagikan, lalu pilih Tambah ke Layar Utama."
                    : "Buka menu browser, lalu pilih Instal aplikasi atau Tambahkan ke layar utama."}
              </div>
            </div>
          )}

          <div className="sec glass">
            <div className="hd">
              <h2>Panduan</h2>
              <div className="hdb">
                <button className="lnk" onClick={() => setTour(true)}>Mulai tur</button>
                <button className="lnk" onClick={() => setSheet("features")}>Daftar fitur</button>
              </div>
            </div>
            <div className="lbl">Kenali semua fitur Clearwell lewat tur singkat atau daftar fitur.</div>
          </div>

          <div className="sec glass">
            <div className="hd"><h2>Tampilan</h2></div>
            <div className="chips" role="group" aria-label="Mode tampilan">
              {([["system", "Sistem"], ["light", "Terang"], ["dark", "Gelap"]] as [Mode, string][]).map(([m, l]) => (
                <button key={m} className={`chip${mode === m ? " on" : ""}`} aria-pressed={mode === m} onClick={() => setMode(m)}>{l}</button>
              ))}
            </div>
          </div>


          <div className="sec glass" data-tour="s-wallet">
            <div className="hd">
              <h2>Dompet</h2>
              <div className="hdb">
                <button className="lnk" disabled={wallets.length < 2} onClick={() => setSheet("transfer")}>Transfer</button>
                <button className="lnk" onClick={() => setSheet("wallets")}>Kelola</button>
              </div>
            </div>
            {wallets.map((w) => (
              <div className="mrow" key={w.id}><span>{w.icon} {w.name}</span><b>{money(balances[w.id] ?? 0)}</b></div>
            ))}
            {transfers.length > 0 && (
              <>
                <div className="lbl" style={{ margin: "12px 0 2px" }}>Transfer terakhir</div>
                {transfers.slice(0, 5).map((t) => (
                  <div className="mrow" key={t.id}>
                    <span className="lbl">{fmtDate(t.date)} · {wName(t.from)} → {wName(t.to)}</span>
                    <span>{rp(t.amount)} {t.proofs?.length ? <button className="rep" aria-label="Lihat bukti" onClick={() => setLightbox({ ids: t.proofs ?? [], index: 0 })}>📎</button> : null}<button className="del" aria-label="Hapus transfer" onClick={() => setTransfers((x) => x.filter((y) => y.id !== t.id))}>✕</button></span>
                  </div>
                ))}
              </>
            )}
          </div>

          <div className="sec glass">
            <div className="hd"><h2>Kategori</h2><button className="lnk" onClick={() => setSheet("cats")}>Kelola</button></div>
            <div className="lbl">Tambah atau hapus kategori pengeluaran dan pemasukan.</div>
          </div>

          <div className="sec glass">
            <div className="hd"><h2>Transaksi berulang</h2><button className="lnk" onClick={() => setSheet("rec")}>Tambah</button></div>
            {recs.length === 0 ? (
              <div className="empty">Belum ada. Cocok untuk gaji, sewa, atau langganan bulanan.</div>
            ) : (
              recs.map((r) => (
                <div className="tx" key={r.id}>
                  <div className="ic">{icon(cats, r.type, r.category)}</div>
                  <div className="m"><b>{r.note || r.category}</b><span>Setiap tanggal {r.day}</span></div>
                  <div className={`amt ${r.type === "income" ? "inc" : "exp"}`}>{rp(r.amount)}</div>
                  <button className="del" aria-label="Hapus" onClick={() => setRecs((x) => x.filter((y) => y.id !== r.id))}>✕</button>
                </div>
              ))
            )}
          </div>

          <div className="sec glass">
            <div className="hd">
              <h2>Baca bukti otomatis</h2>
              <button className="lnk" aria-pressed={ocrOn} onClick={() => setOcrOn((v) => !v)}>{ocrOn ? "Aktif" : "Nonaktif"}</button>
            </div>
            <div className="lbl">Saat gambar bukti dilampirkan di catat cepat, nominal dan tanggal dibaca otomatis. Seluruh proses terjadi di perangkat ini, gambar tidak dikirim ke mana pun.</div>
          </div>

          <div className="sec glass" data-tour="s-export">
            <div className="hd">
              <h2>Ekspor dan reimburse</h2>
              <div className="hdb">
                <button className="lnk" onClick={() => setSheet("export")}>CSV</button>
                <button className="lnk" onClick={() => setSheet("reimburse")}>Reimburse</button>
              </div>
            </div>
            <div className="lbl">Unduh transaksi sebagai CSV, atau buat paket klaim reimburse (rekap dan semua bukti dalam satu ZIP).</div>
          </div>

          <div className="sec glass" data-tour="s-backup">
            <div className="hd"><h2>Cadangan data</h2><button className="lnk" onClick={() => setSheet("data")}>Ekspor / Impor</button></div>
            <div className="lbl">
              Simpan salinan JSON agar data aman jika cache browser dibersihkan.{" "}
              {backup.last ? `Terakhir dicadangkan ${new Date(backup.last).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}.` : "Belum pernah dicadangkan."}
            </div>
          </div>
        </>
      )}

      {fabVisible && <button className="fab" data-tour="fab" aria-label="Tambah transaksi" onClick={() => setSheet("tx")}>+</button>}
      {page === "home" && (
        <>
          {fabOpen && (
            <div className="fabmenu" role="menu">
              <button role="menuitem" onClick={() => { setFabOpen(false); setPrefill({ type: "expense" }); setSheet("tx"); }}>↗ Pengeluaran</button>
              <button role="menuitem" onClick={() => { setFabOpen(false); setPrefill({ type: "income", category: cats.income[0]?.[0] }); setSheet("tx"); }}>↘ Pemasukan</button>
              <button role="menuitem" onClick={() => { setFabOpen(false); setSheet("transfer"); }}>⇄ Transfer</button>
            </div>
          )}
          <button className="rg-fab" aria-label="Catat transaksi baru" aria-expanded={fabOpen} onClick={() => setFabOpen((o) => !o)} style={{ transform: fabOpen ? "rotate(45deg)" : undefined }}>＋</button>
        </>
      )}
      <TabBar page={page} onChange={go} />

      {toast && (
        <div className="toast glass" role="status">
          <span>{toast.text}</span>
          <button onClick={() => { toast.run(); setToast(null); }}>{toast.label}</button>
        </div>
      )}

      {lightbox && <Lightbox ids={lightbox.ids} index={lightbox.index} onClose={() => setLightbox(null)} />}

      {tour && (
        <Tour
          steps={TOUR_STEPS}
          onNavigate={(p) => setPage(p)}
          onClose={() => {
            setTour(false);
            tourStorage.save(true);
          }}
        />
      )}

      {onboard && (
        <Onboarding
          cats={cats}
          wallet={wallets[0]}
          onSkip={() => setOnboard(false)}
          onDone={(r) => {
            setWallets((w) => [{ ...r.wallet, id: w[0].id }, ...w.slice(1)]);
            setBudgets(r.budgets);
            setOnboard(false);
            if (!tourStorage.load()) setTour(true); // pengguna baru: tawarkan tur setelah panduan awal
            navigator.storage?.persist?.().catch(() => {}); // minta browser agar tidak menghapus data otomatis
          }}
        />
      )}

      {goalSheet && (
        <GoalSheet
          mode={goalSheet.mode === "new" ? "new" : "deposit"}
          goal={goalSheet.mode === "deposit" ? goals.find((g) => g.id === goalSheet.id) : undefined}
          onSaveNew={(name, target) => setGoals((g) => [...g, { id: Date.now(), name, target, saved: 0 }])}
          onDeposit={(add) => setGoals((g) => g.map((x) => (goalSheet.mode === "deposit" && x.id === goalSheet.id ? { ...x, saved: x.saved + add } : x)))}
          onClose={() => setGoalSheet(null)}
        />
      )}

      {(sheet === "tx" || editing) && (
        <TxForm
          avg={avgByCat}
          key={editing?.id ?? (prefill ? "prefill" : "new")}
          initial={editing ?? undefined}
          prefill={prefill ?? undefined}
          cats={cats}
          wallets={wallets}
          usage={usage}
          last={last}
          onSave={saveTx}
          onClose={close}
        />
      )}
      {sheet === "budget" && (
        <BudgetForm
          cats={cats}
          budgets={budgets}
          onSave={(c, v) => setBudgets((b) => { const n = { ...b }; if (v > 0) n[c] = v; else delete n[c]; return n; })}
          onClose={close}
        />
      )}
      {sheet === "rec" && <RecForm cats={cats} wallets={wallets} onSave={(r) => setRecs((x) => [...x, r])} onClose={close} />}
      {sheet === "data" && <DataSheet getJson={getJson} onImport={doImport} onBackedUp={() => setBackup((b) => ({ ...b, last: Date.now() }))} onClose={close} />}
      {sheet === "cats" && <CategorySheet cats={cats} onChange={setCats} onClose={close} />}
      {sheet === "export" && <ExportSheet tx={tx} wallets={wallets} onClose={close} />}
      {sheet === "reimburse" && <ReimburseSheet tx={tx} wallets={wallets} cats={cats} onStatus={setReimburseStatus} onClose={close} />}
      {sheet === "features" && <FeaturesSheet onStartTour={() => { close(); setTour(true); }} onClose={close} />}
      {sheet === "wallets" && <WalletSheet wallets={wallets} balances={balances} used={used} onChange={setWallets} onClose={close} />}
      {sheet === "transfer" && (
        <TransferSheet
          wallets={wallets}
          onSave={(t) => setTransfers((x) => [t, ...x].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id))}
          onClose={close}
        />
      )}
    </UsedProofs.Provider>
  );
}
