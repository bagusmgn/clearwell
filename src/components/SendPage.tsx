import { useMemo, useState } from "react";
import type { Categories, Transaction, Wallet } from "../types";
import { rp, today, walletIdOf } from "../lib/domain";
import { AmountInput } from "./Sheets";

const CHIPS = ["50000", "100000", "250000", "500000"];

/** Layar "Kirim": nominal besar, pilih cepat, catatan, dan tombol geser/konfirmasi. */
export function SendPage({ cats, wallets, balances, onSend, onBack }: {
  cats: Categories;
  wallets: Wallet[];
  balances: Record<number, number>;
  onSend: (t: Transaction) => void;
  onBack: () => void;
}) {
  const [amount, setAmount] = useState("250000");
  const [note, setNote] = useState("");
  const [walletId, setWalletId] = useState(wallets[0].id);
  const [category, setCategory] = useState(cats.expense[0]?.[0] ?? "Lainnya");
  const n = Number(amount) || 0;
  const avail = balances[walletId] ?? 0;
  const over = n > avail;
  const ok = n > 0 && !over;
  const cat = useMemo(() => cats.expense, [cats]);

  const send = () => {
    if (!ok) return;
    onSend({ id: Date.now(), type: "expense", amount: n, category, note: note.trim() || "Kirim", date: today(), walletId: walletIdOf({ walletId }, wallets) });
    setNote("");
    onBack();
  };

  return (
    <>
      <div className="sd-head">
        <button className="rd-menu" aria-label="Kembali" onClick={onBack}>‹</button>
        <span>Kirim uang</span>
        <span style={{ width: 42 }} />
      </div>
      <div className="sd-to glass">
        <span className="sd-av">{(wallets.find((w) => w.id === walletId)?.name ?? "D")[0]}</span>
        <div style={{ flex: 1 }}>
          <div className="sd-name">Dari {wallets.find((w) => w.id === walletId)?.name}</div>
          <div className="lbl">Saldo {rp(avail)}</div>
        </div>
        {wallets.length > 1 && (
          <select aria-label="Pilih dompet" value={walletId} onChange={(e) => setWalletId(Number(e.target.value))}>
            {wallets.map((w) => <option key={w.id} value={w.id}>{w.icon} {w.name}</option>)}
          </select>
        )}
      </div>
      <div className="sd-amount glass">
        <div className="lbl">Jumlah yang dikirim</div>
        <div className="sd-big"><AmountInput value={amount} onChange={setAmount} autoFocus /></div>
        <div className={over ? "sd-badge bad" : "sd-badge"}>{over ? `Melebihi saldo ${rp(avail)}` : `Tersedia ${rp(avail)}`}</div>
        <div className="chips" style={{ justifyContent: "center", marginTop: 14 }}>
          {CHIPS.map((c) => (
            <button key={c} type="button" className={`chip${amount === c ? " on" : ""}`} onClick={() => setAmount(c)}>{rp(Number(c))}</button>
          ))}
        </div>
      </div>
      <div className="sd-row glass">
        <label className="lbl" htmlFor="sd-cat">Kategori</label>
        <select id="sd-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
          {cat.map(([c, i]) => <option key={c} value={c}>{i} {c}</option>)}
        </select>
      </div>
      <div className="sd-row glass">
        <input type="text" placeholder="Tambah catatan (opsional)" aria-label="Catatan" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <button className="sd-go" disabled={!ok} onClick={send}>Kirim {rp(n)}</button>
    </>
  );
}
