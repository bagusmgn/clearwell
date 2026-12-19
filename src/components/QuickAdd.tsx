import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Budgets, Categories, LastUsed, Wallet } from "../types";
import { daysAgo, fmtDate, icon, rp, today } from "../lib/domain";
import { formatQuick, parseMulti, parseQuick, type QuickResult } from "../lib/quick";
import { looksLikeBankText, mergeReceipt, parseReceiptText, type ReceiptInfo } from "../lib/receipt";
import { budgetNotes } from "../lib/budgetcheck";
import { shortRp, type Frequent } from "../lib/frequent";
import { readReceipt } from "../lib/ocr";
import { Lightbox, Thumb, useProofs } from "./Proof";

const EXAMPLES = ["kopi 20rb", "kopi 20rb, parkir 5rb", "gaji 5jt"];

export function QuickAdd({ cats, wallets, last, budgets, monthSpent, monthKey, frequent, onAdd, onDetail, onRepeat, ocrEnabled }: {
  cats: Categories;
  wallets: Wallet[];
  last: LastUsed;
  budgets: Budgets;
  monthSpent: Record<string, number>; // pengeluaran bulan berjalan per kategori
  monthKey: string; // YYYY-MM bulan berjalan
  frequent: Frequent[];
  onAdd: (items: QuickResult[], proofs: string[]) => void;
  onDetail: (r: QuickResult, proofs: string[]) => void;
  onRepeat: (f: Frequent) => void;
  ocrEnabled: boolean;
}) {
  const [text, setText] = useState("");
  const [proofs, setProofs] = useState<string[]>([]);
  const [view, setView] = useState<number | null>(null);
  const [ocrById, setOcrById] = useState<Record<string, ReceiptInfo>>({});
  const [reading, setReading] = useState({ n: 0, progress: 0 });
  const [ocrErr, setOcrErr] = useState("");
  const [pasted, setPasted] = useState<ReceiptInfo | null>(null); // hasil baca SMS/notifikasi bank yang ditempel
  const [smsMsg, setSmsMsg] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null); // jumlah karakter non-titik sebelum kursor

  // Gambar yang baru dilampirkan dibaca otomatis (nominal, tanggal, keterangan) di perangkat
  const onAdded = (file: File, id: string) => {
    if (!ocrEnabled || !file.type.startsWith("image/")) return;
    setOcrErr("");
    setReading((r) => ({ n: r.n + 1, progress: 0 }));
    readReceipt(file, (p) => setReading((r) => ({ ...r, progress: p })))
      .then((info) => setOcrById((m) => ({ ...m, [id]: info })))
      .catch((e) => setOcrErr(e instanceof Error ? e.message : "Gagal membaca bukti."))
      .finally(() => setReading((r) => ({ n: Math.max(0, r.n - 1), progress: 0 })));
  };
  const { busy, err, warn, add } = useProofs(proofs, setProofs, 3, onAdded);

  // SMS atau notifikasi bank yang ditempel dibaca seperti bukti, bukan dimasukkan sebagai teks
  const takePasted = (t: string) => {
    const info = parseReceiptText(t, today());
    setText("");
    if (info.amount) {
      setPasted(info);
      setSmsMsg("");
    } else {
      setPasted(null);
      setSmsMsg("Nominal tidak ditemukan di teks yang ditempel. Ketik manual, misalnya “transfer 350rb”.");
    }
  };
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const t = e.clipboardData.getData("text");
    if (!looksLikeBankText(t)) return;
    e.preventDefault();
    takePasted(t);
  };
  const pasteFromClipboard = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (!t.trim()) return setSmsMsg("Clipboard kosong. Salin dulu SMS atau notifikasi banknya.");
      if (looksLikeBankText(t)) takePasted(t);
      else setText(formatQuick(t.trim().slice(0, 200)));
    } catch {
      setSmsMsg("Tidak bisa membaca clipboard. Tekan lama di kolom catat cepat, lalu pilih Tempel.");
    }
  };

  const onType = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    // keyboard HP sering menempel lewat saran clipboard tanpa event paste: lonjakan teks panjang yang mirip SMS bank
    if (raw.length > text.length + 25 && looksLikeBankText(raw)) return takePasted(raw);
    caret.current = raw.slice(0, e.target.selectionStart ?? raw.length).replace(/\./g, "").length;
    setSmsMsg("");
    setText(formatQuick(raw));
  };
  // setelah titik ditambah/dihapus, kembalikan kursor ke posisi yang sama
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (caret.current === null || !el) return;
    let count = 0;
    let i = 0;
    while (i < el.value.length && count < caret.current) {
      if (el.value[i] !== ".") count++;
      i++;
    }
    el.setSelectionRange(i, i);
    caret.current = null;
  }, [text]);

  // Satu kalimat bisa berisi beberapa transaksi ("kopi 20rb, parkir 5rb")
  const parsed = useMemo(() => parseMulti(text, cats, wallets, last), [text, cats, wallets, last]);
  const multi = parsed.length > 1;
  const receipt = multi ? undefined : pasted ?? proofs.map((id) => ocrById[id]).find((x) => x?.amount);
  const items = useMemo(
    () => (multi ? parsed : [mergeReceipt(parsed[0] ?? parseQuick("", cats, wallets, last), receipt, cats)]),
    [multi, parsed, receipt, cats, wallets, last],
  );
  const eff = items[0];
  const missing = items.filter((i) => i.amount <= 0);
  const ok = items.length > 0 && missing.length === 0;
  const fromReceipt = !multi && !!receipt && (parsed[0]?.amount ?? 0) <= 0 && eff.amount > 0;
  const hasInput = text.trim().length > 0 || proofs.length > 0 || pasted !== null;
  const hasImage = proofs.some((id) => id in ocrById) || reading.n > 0;
  const notes = useMemo(() => budgetNotes(items, budgets, monthSpent, monthKey), [items, budgets, monthSpent, monthKey]);
  const total = items.reduce((s, i) => s + (i.type === "income" ? i.amount : -i.amount), 0);

  const reset = () => {
    setText("");
    setProofs([]);
    setOcrById({});
    setOcrErr("");
    setPasted(null);
    setSmsMsg("");
  };
  const submit = () => {
    if (!ok) return;
    onAdd(items, proofs);
    reset();
  };
  const detail = () => {
    onDetail(eff, proofs);
    reset();
  };
  const wName = (id?: number) => wallets.find((w) => w.id === id)?.name ?? wallets[0].name;
  const dateText = (d: string) => (d === today() ? "" : d === daysAgo(1) ? "Kemarin" : fmtDate(d));
  const dateLabel = dateText(eff.date);

  return (
    <div className="quick glass" data-tour="quick">
      <div className="qrow">
        <button className="qattach" data-tour="attach" type="button" aria-label="Lampirkan bukti atau file" title="Lampirkan bukti (gambar atau PDF)" disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? "⏳" : "📎"}
          {proofs.length > 0 && <b>{proofs.length}</b>}
        </button>
        <input
          ref={inputRef}
          type="text"
          inputMode="text"
          enterKeyHint="done"
          placeholder={proofs.length || pasted ? "Keterangan (opsional)" : "Catat cepat: makan siang 35rb"}
          aria-label="Catat transaksi cepat"
          value={text}
          onChange={onType}
          onPaste={onPaste}
          onKeyDown={(e) => { if (e.key === "Enter") submit(); }}
        />
        <button className="qgo" disabled={!ok} onClick={submit}>Catat</button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*,application/pdf"
        multiple
        hidden
        onChange={(e) => {
          add(e.target.files);
          e.target.value = "";
        }}
      />

      {proofs.length > 0 && (
        <div className="qproofs">
          {proofs.map((id, i) => (
            <Thumb key={id} id={id} small onOpen={() => setView(i)} onRemove={() => setProofs((p) => p.filter((x) => x !== id))} />
          ))}
        </div>
      )}
      {err && <div className="msg" style={{ color: "var(--exp)" }}>{err}</div>}
      {ocrErr && <div className="msg" style={{ color: "var(--exp)" }}>{ocrErr}</div>}
      {smsMsg && <div className="msg">{smsMsg}</div>}
      {warn && <div className="warnmsg">{warn}</div>}

      {hasInput ? (
        <>
          {multi ? (
            <div className="qmulti">
              {items.map((it, i) => (
                <div className="qitem" key={i}>
                  <span>{icon(cats, it.type, it.category)} {it.note || it.category}{it.reimburse ? " ↩️" : ""}</span>
                  {it.amount > 0 ? (
                    <b className={it.type === "income" ? "inc" : "exp"}>{it.type === "income" ? "+" : "−"}{rp(it.amount)}</b>
                  ) : (
                    <span className="exp" style={{ fontSize: 12 }}>belum ada nominal</span>
                  )}
                </div>
              ))}
              <div className="qtotal">
                <span>{items.length} transaksi{dateText(eff.date) ? ` · ${dateText(eff.date)}` : ""}{wallets.length > 1 && eff.hasWallet ? ` · ${wName(eff.walletId)}` : ""}{proofs.length > 0 ? ` · 📎 ke semua` : ""}</span>
                <b>Total {total < 0 ? "−" : "+"}{rp(Math.abs(total))}</b>
              </div>
            </div>
          ) : null}
          <div className="qprev">
            {multi ? (
              missing.length > 0 && <span className="lbl">Tambahkan nominal untuk: {missing.map((m) => m.note || m.category).join(", ")}</span>
            ) : eff.amount > 0 ? (
              <>
                <span className={`qtag ${eff.type === "income" ? "inc" : "exp"}`}>{eff.type === "income" ? "+" : "−"}{rp(eff.amount)}</span>
                <span className="qtag">{icon(cats, eff.type, eff.category)} {eff.category}</span>
                {wallets.length > 1 && <span className="qtag">{wName(eff.walletId)}</span>}
                {dateLabel && <span className="qtag">{dateLabel}</span>}
                {eff.note && <span className="qtag">{eff.note}</span>}
                {eff.reimburse && <span className="qtag">↩️ Reimburse</span>}
                {proofs.length > 0 && <span className="qtag">📎 {proofs.length}</span>}
                {fromReceipt && <span className="qtag">{pasted ? "📩 dari SMS" : "🔍 dari bukti"}</span>}
                {reading.n > 0 && <span className="lbl">Membaca bukti…</span>}
              </>
            ) : reading.n > 0 ? (
              <span className="lbl">🔍 Membaca bukti… {Math.round(reading.progress * 100)}%</span>
            ) : hasImage && ocrEnabled ? (
              <span className="lbl">Nominal tidak terbaca dari bukti. Ketik nominalnya, misalnya 350rb.</span>
            ) : (
              <span className="lbl">Tambahkan nominal, misalnya 35rb, 1,5jt, atau 35.000</span>
            )}
            {pasted && <button className="chip sm" onClick={() => setPasted(null)} aria-label="Buang hasil baca SMS">✕ SMS</button>}
            {!multi && <button className="lnk" onClick={detail}>Detail</button>}
          </div>
          {notes.map((n) => (
            <div key={n.category} className={`bnote ${n.level}`}>
              {n.level === "over"
                ? `🚨 ${n.category}: melebihi anggaran ${rp(n.after - n.budget)}`
                : n.level === "warn"
                  ? `⚠️ ${n.category}: tersisa ${rp(n.budget - n.after)} (${Math.round((n.after / n.budget) * 100)}% terpakai)`
                  : `💡 ${n.category}: sisa ${rp(n.budget - n.after)} dari ${rp(n.budget)}`}
            </div>
          ))}
          {fromReceipt && receipt?.topup && (
            <div className="msg">Terdeteksi top up. Jika ini memindahkan saldo antar dompet kamu sendiri, lebih tepat dicatat lewat Transfer (Beranda &gt; Dompet).</div>
          )}
        </>
      ) : (
        <div className="qhint">
          {frequent.length > 0 ? (
            <>
              <span>Biasa:</span>
              {frequent.map((f, i) => (
                <button key={i} className="chip sm" title={`Catat ${f.note || f.category} ${rp(f.amount)} hari ini`} onClick={() => onRepeat(f)}>
                  {icon(cats, f.type, f.category)} {f.note || f.category} {shortRp(f.amount)}
                </button>
              ))}
            </>
          ) : (
            <>
              <span>Contoh:</span>
              {EXAMPLES.map((e) => (
                <button key={e} className="chip sm" onClick={() => setText(e)}>{e}</button>
              ))}
            </>
          )}
          <button className="chip sm" onClick={pasteFromClipboard}>📋 Tempel SMS bank</button>
        </div>
      )}
      {view !== null && <Lightbox ids={proofs} index={view} onClose={() => setView(null)} />}
    </div>
  );
}
