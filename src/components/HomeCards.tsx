import { useState } from "react";
import type { Goal } from "../lib/storage";
import { rp } from "../lib/domain";
import { AmountInput, Field, Sheet } from "./Sheets";

export interface WeekInfo { thisWeek: number; lastWeek: number; topCat?: string; topDelta?: number; }

/** 2. Pengingat catat harian + 3. ulangi transaksi kemarin */
export function ReminderCard({ onAdd, onRepeatYesterday, yesterdayCount }: { onAdd: () => void; onRepeatYesterday: () => void; yesterdayCount: number }) {
  return (
    <div className="sec glass hc">
      <div className="hc-title">Ada pengeluaran hari ini?</div>
      <div className="lbl">Belum ada catatan untuk hari ini. Catat sekarang supaya tidak terlewat.</div>
      <div className="hc-row">
        <button className="lnk" onClick={onAdd}>Catat sekarang</button>
        {yesterdayCount > 0 && <button className="lnk" onClick={onRepeatYesterday}>Ulangi {yesterdayCount} transaksi kemarin</button>}
      </div>
    </div>
  );
}

/** 6. Ringkasan mingguan */
export function WeeklyCard({ info }: { info: WeekInfo }) {
  const diff = info.thisWeek - info.lastWeek;
  const pct = info.lastWeek > 0 ? Math.round((diff / info.lastWeek) * 100) : null;
  return (
    <div className="sec glass hc">
      <div className="hc-title">7 hari terakhir</div>
      <div className="hc-big">{rp(info.thisWeek)}</div>
      <div className="lbl">
        {pct === null ? "Belum ada data minggu lalu untuk dibandingkan." : `${diff >= 0 ? "Naik" : "Turun"} ${Math.abs(pct)}% dibanding 7 hari sebelumnya`}
      </div>
      {info.topCat && info.topDelta !== undefined && (
        <div className="lbl" style={{ marginTop: 6 }}>{info.topDelta >= 0 ? "▲" : "▼"} {info.topCat} {info.topDelta >= 0 ? "naik" : "turun"} {rp(Math.abs(info.topDelta))}</div>
      )}
    </div>
  );
}

/** 7. Prakiraan saldo akhir bulan */
export function ForecastCard({ balance, forecast, daysLeft }: { balance: number; forecast: number; daysLeft: number }) {
  return (
    <div className="sec glass hc">
      <div className="hc-title">Perkiraan saldo akhir bulan</div>
      <div className="hc-big" style={{ color: forecast < 0 ? "var(--exp)" : undefined }}>{rp(Math.round(forecast))}</div>
      <div className="lbl">Dari saldo {rp(balance)} dengan rata-rata 30 hari terakhir, {daysLeft} hari lagi.</div>
      {forecast < 0 && <div className="bnote over">Diperkirakan saldo habis sebelum akhir bulan. Kurangi pengeluaran.</div>}
    </div>
  );
}

/** 8. Target tabungan */
export function GoalsCard({ goals, onNew, onSave }: { goals: Goal[]; onNew: () => void; onSave: (id: number, add: number) => void }) {
  return (
    <div className="sec glass hc">
      <div className="hc-row" style={{ justifyContent: "space-between" }}>
        <div className="hc-title">Target tabungan</div>
        <button className="lnk" onClick={onNew}>Tambah</button>
      </div>
      {goals.length === 0 && <div className="lbl">Misalnya dana darurat atau liburan. Tambah target untuk mulai menabung.</div>}
      {goals.map((g) => {
        const pct = Math.min(100, Math.round((g.saved / g.target) * 100));
        return (
          <div key={g.id} className="goal">
            <div className="hc-row" style={{ justifyContent: "space-between" }}>
              <b>{g.name}</b><span className="lbl">{rp(g.saved)} / {rp(g.target)}</span>
            </div>
            <div className="bar"><i style={{ width: `${pct}%` }} /></div>
            <div className="hc-row" style={{ justifyContent: "space-between", marginTop: 4 }}>
              <span className="lbl">{pct >= 100 ? "Tercapai" : `${pct}% · sisa ${rp(g.target - g.saved)}`}</span>
              {pct < 100 && <button className="lnk" onClick={() => onSave(g.id, 0)}>Setor</button>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Form target baru dan setoran */
export function GoalSheet({ mode, goal, onSaveNew, onDeposit, onClose }: {
  mode: "new" | "deposit"; goal?: Goal;
  onSaveNew: (name: string, target: number) => void; onDeposit: (add: number) => void; onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [add, setAdd] = useState("");
  if (mode === "new") {
    const ok = name.trim().length > 0 && Number(target) > 0;
    return (
      <Sheet title="Target tabungan baru" onClose={onClose}>
        <Field label="Nama target"><input type="text" aria-label="Nama target" placeholder="Contoh: Dana darurat" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Jumlah target (Rp)"><AmountInput value={target} onChange={setTarget} /></Field>
        <button className="go" disabled={!ok} onClick={() => { onSaveNew(name.trim(), Number(target)); onClose(); }}>Simpan target</button>
      </Sheet>
    );
  }
  return (
    <Sheet title={`Setor ke ${goal?.name ?? ""}`} onClose={onClose}>
      <Field label="Jumlah setoran (Rp)"><AmountInput value={add} onChange={setAdd} autoFocus /></Field>
      <button className="go" disabled={!(Number(add) > 0)} onClick={() => { onDeposit(Number(add)); onClose(); }}>Setor</button>
    </Sheet>
  );
}
