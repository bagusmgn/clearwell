import { useState } from "react";
import type { Budgets, Categories, Wallet } from "../types";
import { icon as catIcon, rp } from "../lib/domain";
import { AmountInput, Field } from "./Sheets";

// Pola saran: sisa dari total di bawah ini bisa untuk tabungan
const SHARE: Record<string, number> = { Makan: 0.25, Transport: 0.1, Tagihan: 0.15, Belanja: 0.15, Hiburan: 0.1, Lainnya: 0.05 };

const suggest = (income: number, cats: Categories) => {
  const r: Record<string, string> = {};
  for (const [c] of cats.expense) {
    const p = SHARE[c];
    if (p) r[c] = String(Math.round((income * p) / 5000) * 5000);
  }
  return r;
};

const WALLET_TYPES: [string, string][] = [["Tunai", "💵"], ["Rekening bank", "🏦"], ["E-wallet", "📱"]];

export function Onboarding({ cats, wallet, onDone, onSkip }: {
  cats: Categories;
  wallet: Wallet;
  onDone: (r: { wallet: Wallet; budgets: Budgets }) => void;
  onSkip: () => void;
}) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState(wallet.name);
  const [icon, setIcon] = useState(wallet.icon);
  const [initial, setInitial] = useState(wallet.initial ? String(wallet.initial) : "");
  const [income, setIncome] = useState("");
  const [amounts, setAmounts] = useState<Record<string, string>>({});

  const finish = () => {
    const budgets: Budgets = {};
    for (const [c, v] of Object.entries(amounts)) if (Number(v) > 0) budgets[c] = Number(v);
    onDone({ wallet: { ...wallet, name: name.trim() || "Tunai", icon, initial: Number(initial) || 0 }, budgets });
  };
  const next = () => {
    if (step === 0) return setStep(1);
    if (step === 1) {
      if (Number(income) > 0) {
        setAmounts(suggest(Number(income), cats));
        return setStep(2);
      }
      return finish(); // tanpa penghasilan: lewati saran anggaran
    }
    finish();
  };

  const total = Object.values(amounts).reduce((s, v) => s + (Number(v) || 0), 0);
  const pct = Number(income) > 0 ? Math.round((total / Number(income)) * 100) : 0;
  const nextLabel = step === 2 ? "Selesai" : step === 1 && !(Number(income) > 0) ? "Lewati" : "Lanjut";

  return (
    <div className="onb" role="dialog" aria-modal="true" aria-label="Panduan awal">
      <div className="card glass">
        <div className="dots" aria-hidden="true">
          {[0, 1, 2].map((i) => <i key={i} className={i === step ? "on" : ""} />)}
        </div>

        {step === 0 && (
          <>
            <h2>Selamat datang di Clearwell 👋</h2>
            <p>Catat keuangan harianmu dengan cepat. Siapkan dompet pertamamu dulu, hanya butuh sekitar 30 detik.</p>
            <div className="chips" style={{ marginBottom: 12 }}>
              {WALLET_TYPES.map(([n, i]) => (
                <button key={n} type="button" className={`chip${name === n ? " on" : ""}`} onClick={() => { setName(n); setIcon(i); }}>{i} {n}</button>
              ))}
            </div>
            <Field label="Nama dompet"><input type="text" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Saldo saat ini (Rp)"><AmountInput value={initial} onChange={setInitial} /></Field>
          </>
        )}

        {step === 1 && (
          <>
            <h2>Berapa penghasilan bulananmu?</h2>
            <p>Dipakai untuk menyarankan anggaran. Opsional, dan hanya tersimpan di perangkat ini.</p>
            <Field label="Penghasilan per bulan (Rp)"><AmountInput value={income} onChange={setIncome} autoFocus /></Field>
          </>
        )}

        {step === 2 && (
          <>
            <h2>Saran anggaran bulanan</h2>
            <p>Berdasarkan penghasilanmu, kira-kira begini pembagiannya. Angkanya bebas kamu ubah.</p>
            {Object.keys(amounts).map((c) => (
              <div className="mrow" key={c}>
                <span>{catIcon(cats, "expense", c)} {c}</span>
                <div className="f" style={{ margin: 0, width: 150 }}>
                  <AmountInput value={amounts[c]} onChange={(v) => setAmounts((a) => ({ ...a, [c]: v }))} />
                </div>
              </div>
            ))}
            <div className="lbl" style={{ margin: "10px 0 14px" }}>
              Total {rp(total)} ({pct}% dari penghasilan){pct < 100 ? `, sisanya sekitar ${100 - pct}% bisa untuk tabungan.` : "."}
            </div>
          </>
        )}

        <div className="row">
          {step > 0 && <button className="go alt" onClick={() => setStep(step - 1)}>Kembali</button>}
          <button className="go" onClick={next}>{nextLabel}</button>
        </div>
        <button className="skip" onClick={onSkip}>Lewati semua</button>
      </div>
    </div>
  );
}
