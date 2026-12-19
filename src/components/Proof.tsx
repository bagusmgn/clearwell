import { createContext, useContext, useEffect, useRef, useState } from "react";
import { getFile, prepareFile, putFile } from "../lib/images";

/** Id lampiran yang sudah dipakai transaksi/transfer lain (untuk peringatan dobel). Diisi oleh App. */
export const UsedProofs = createContext<Set<string>>(new Set());

const fmtSize = (n: number) =>
  n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

interface Info {
  url: string;
  name: string;
  type: string;
  size: number;
}

export function useFileInfo(id: string) {
  const [info, setInfo] = useState<Info | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let alive = true;
    let u: string | null = null;
    setInfo(null);
    setMissing(false);
    if (!id) return;
    getFile(id)
      .then((f) => {
        if (!alive) return;
        if (!f) return setMissing(true);
        u = URL.createObjectURL(f.blob);
        setInfo({ url: u, name: f.name ?? "lampiran", type: f.blob.type, size: f.blob.size });
      })
      .catch(() => {
        if (alive) setMissing(true);
      });
    return () => {
      alive = false;
      if (u) URL.revokeObjectURL(u);
    };
  }, [id]);
  return { info, missing };
}

/** Logika menambah lampiran: kompres/validasi, simpan, dan deteksi file yang sama. */
export function useProofs(value: string[], onChange: (ids: string[]) => void, max = 3, onAdded?: (file: File, id: string) => void) {
  const used = useContext(UsedProofs);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [warn, setWarn] = useState("");

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setErr("");
    setWarn("");
    const next = [...value];
    const warns: string[] = [];
    try {
      for (const f of Array.from(files)) {
        if (next.length >= max) {
          warns.push(`Maksimal ${max} lampiran.`);
          break;
        }
        const p = await prepareFile(f);
        const { id, existed } = await putFile(p.blob, p.name, p.hash);
        if (next.includes(id)) {
          warns.push(`"${p.name}" sudah ditambahkan.`);
          continue;
        }
        if (existed && used.has(id)) warns.push(`"${p.name}" sudah pernah dipakai di transaksi lain. Pastikan tidak tercatat dobel.`);
        next.push(id);
        onAdded?.(f, id);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal menyimpan lampiran.");
    }
    if (next.length !== value.length) onChange(next);
    if (warns.length) setWarn(warns.join(" "));
    setBusy(false);
  };
  return { busy, err, warn, add };
}

export function Thumb({ id, onOpen, onRemove, small }: { id: string; onOpen: () => void; onRemove?: () => void; small?: boolean }) {
  const { info, missing } = useFileInfo(id);
  const pdf = info?.type === "application/pdf";
  return (
    <div className={`tw${small ? " sm" : ""}`}>
      <button type="button" className="thumb" aria-label="Lihat lampiran" onClick={onOpen}>
        {pdf ? (
          <span className="pdfthumb">📄<small>PDF</small></span>
        ) : info ? (
          <img src={info.url} alt="Bukti" />
        ) : (
          <span className="lbl">{missing ? "Hilang" : "..."}</span>
        )}
      </button>
      {onRemove && <button type="button" className="x" aria-label="Hapus lampiran" onClick={onRemove}>✕</button>}
    </div>
  );
}

const ACCEPT = "image/*,application/pdf";

/** Pemilih lampiran (gambar atau PDF): tambah, pratinjau, hapus. Menyimpan id lampiran. */
export function ProofPicker({ value, onChange, max = 3 }: { value: string[]; onChange: (ids: string[]) => void; max?: number }) {
  const { busy, err, warn, add } = useProofs(value, onChange, max);
  const [view, setView] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);

  return (
    <div>
      <div className="proofs">
        {value.map((id, i) => (
          <Thumb key={id} id={id} onOpen={() => setView(i)} onRemove={() => onChange(value.filter((x) => x !== id))} />
        ))}
        {value.length < max && (
          <button type="button" className="addproof" disabled={busy} onClick={() => input.current?.click()}>
            <span style={{ fontSize: 20 }}>{busy ? "⏳" : "📎"}</span>
            <span>{busy ? "Memproses" : "Tambah"}</span>
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          add(e.target.files);
          e.target.value = "";
        }}
      />
      {err && <div className="msg" style={{ color: "var(--exp)" }}>{err}</div>}
      {warn && <div className="warnmsg">{warn}</div>}
      <div className="msg">Foto, screenshot, atau PDF (maks 5 MB), hingga {max} lampiran. Gambar otomatis dikompres. Hanya disimpan di perangkat ini.</div>
      {view !== null && <Lightbox ids={value} index={view} onClose={() => setView(null)} />}
    </div>
  );
}

/** Tampilan layar penuh: gambar ditampilkan langsung, PDF dibuka atau disimpan lewat tombol. */
export function Lightbox({ ids, index, onClose }: { ids: string[]; index: number; onClose: () => void }) {
  const [i, setI] = useState(Math.min(index, Math.max(0, ids.length - 1)));
  const id = ids[i] ?? "";
  const { info, missing } = useFileInfo(id);
  const prev = () => setI((n) => (n - 1 + ids.length) % ids.length);
  const next = () => setI((n) => (n + 1) % ids.length);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && ids.length > 1) prev();
      else if (e.key === "ArrowRight" && ids.length > 1) next();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!id) return null;
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="Lampiran" onClick={onClose}>
      <button className="lbbtn lbclose" aria-label="Tutup" onClick={onClose}>✕</button>
      {info?.type === "application/pdf" ? (
        <div className="lbfile" onClick={stop}>
          <div style={{ fontSize: 52 }}>📄</div>
          <div>{info.name}</div>
          <div className="lbsub">{fmtSize(info.size)}</div>
          <div className="row" style={{ width: "100%" }}>
            <a className="go" href={info.url} target="_blank" rel="noopener noreferrer">Buka PDF</a>
            <a className="go alt" href={info.url} download={info.name}>Simpan</a>
          </div>
        </div>
      ) : info ? (
        <img src={info.url} alt={`Lampiran ${i + 1} dari ${ids.length}`} onClick={stop} />
      ) : (
        <div className="lbmsg" onClick={stop}>{missing ? "Lampiran tidak ditemukan. Lampiran tidak ikut dalam backup JSON." : "Memuat..."}</div>
      )}
      {ids.length > 1 && (
        <>
          <button className="lbbtn lbprev" aria-label="Sebelumnya" onClick={(e) => { e.stopPropagation(); prev(); }}>‹</button>
          <button className="lbbtn lbnext" aria-label="Berikutnya" onClick={(e) => { e.stopPropagation(); next(); }}>›</button>
          <div className="lbcount">{i + 1} / {ids.length}</div>
        </>
      )}
    </div>
  );
}
