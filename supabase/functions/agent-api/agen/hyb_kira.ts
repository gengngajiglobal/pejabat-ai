// Kira kutipan HYB untuk satu bulan. Port terus daripada skills/hyb-gng/kutipan_hyb.py,
// yang sama dengan kira() dalam app.js CRM HYB:
//   kutipan tempat = yuran pelajar Aktif berstatus Dibayar (amaun sebenar dari lejar, atau yuran tempat)
//                  + tajaan diterima (lejar ref_id = id penaja, bulan sama)
//                  + yuran pendaftaran yang diterima dalam bulan kalendar itu (waktu Malaysia)
// Input: hasil fungsi ai_hyb_data di CRM HYB (tiada nama atau telefon).
import { BULAN } from "../asas.ts";

type B = Record<string, any>;
const STATUS: Record<string, string> = { Dibayar: "dibayar", "Belum bayar": "belum", Tertunggak: "tertunggak", Ditaja: "ditaja", Dikecualikan: "kecuali" };
const ALIAS: Record<string, string> = { Mar: "Mac", May: "Mei", Aug: "Ogo", Oct: "Okt", Dec: "Dis", Ogs: "Ogo" };

const num = (x: unknown) => {
  const n = parseFloat(String(x ?? "").replace("RM", "").replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
};
const masaMs = (x: unknown) => {
  const t = Date.parse(String(x ?? ""));
  return Number.isFinite(t) ? t : null;
};

/** "nov 2026", "Yuran Nov 2026" -> "Yuran Nov 2026" */
export function normalBulan(b: string): string {
  let s = b.trim();
  if (!s.toLowerCase().startsWith("yuran")) s = "Yuran " + s;
  const p = s.split(/\s+/);
  if (p.length === 3) {
    let m = p[1].slice(0, 3);
    m = m[0].toUpperCase() + m.slice(1).toLowerCase();
    s = `Yuran ${ALIAS[m] ?? m} ${p[2]}`;
  }
  return s;
}

export function kiraKutipan(d: B) {
  const b: string = d.bulan;
  const tet = d.tetapan ?? {};
  const yuranStd = num(tet.yuran_standard);
  const tempat = new Map<string, B>((d.tempat ?? []).map((t: B) => [String(t.id), t]));

  // Status yuran setiap pelajar (rekod paling baru jika berganda)
  const st = new Map<string, [number, string]>();
  for (const y of d.yuran ?? []) {
    const pid = String(y.pelajar_id);
    const t = masaMs(y.dikemas) ?? -Infinity;
    const ada = st.get(pid);
    if (!ada || t >= ada[0]) st.set(pid, [t, String(y.status)]);
  }

  // Lejar: susun ikut masa, id
  const lejar = (d.lejar ?? [])
    .map((r: B) => ({ id: num(r.id), masa: masaMs(r.masa), ref: String(r.ref_id), bulan: String(r.bulan), amaun: num(r.amaun), tempat: String(r.tempat_id) }))
    .filter((x: B) => x.amaun !== 0)
    .sort((a: B, c: B) => ((a.masa ?? -Infinity) - (c.masa ?? -Infinity)) || (a.id - c.id));

  // amaunBayar: kiraan bersih +1/-1, amaun positif terakhir
  const net = new Map<string, number>(), amt = new Map<string, number>();
  for (const x of lejar) {
    const k = `${x.ref}|${x.bulan}`;
    net.set(k, (net.get(k) ?? 0) + (x.amaun > 0 ? 1 : -1));
    if (x.amaun > 0) amt.set(k, x.amaun);
  }
  const amaunBayar = (k: string) => ((net.get(k) ?? 0) > 0 ? amt.get(k) : undefined);

  const kosong = () => ({ aktif: 0, dibayar: 0, belum: 0, tertunggak: 0, ditaja: 0, kecuali: 0, kosong: 0 });
  const per = new Map<string, B>();
  for (const [tid, t] of tempat) per.set(tid, { ...kosong(), wang: 0, yuran: num(t.yuran) || yuranStd });
  const tot: B = { ...kosong(), tanpa_tempat: 0 };
  const belum: B[] = [];
  for (const p of d.pelajar ?? []) {
    if (String(p.status) !== "Aktif") continue;
    const pid = String(p.id), tid = String(p.tempat_id);
    const s = st.get(pid)?.[1] ?? "";
    const k = STATUS[s] ?? "kosong";
    tot.aktif++; tot[k]++;
    const r = per.get(tid);
    if (r) {
      r.aktif++; r[k]++;
      if (k === "dibayar") r.wang += amaunBayar(`${pid}|${b}`) || r.yuran;
      if (k === "belum" || k === "tertunggak" || k === "kosong") belum.push({ pelajar: pid, tempat: tid, status: s || "(kosong)" });
    } else tot.tanpa_tempat++;
  }

  // Tajaan diterima
  const tj = new Map<string, number>();
  for (const pj of d.penaja ?? []) {
    const sid = String(pj.id), tid = String(pj.tempat_id);
    const rm = lejar.filter((x: B) => x.ref === sid && x.bulan === b).reduce((s: number, x: B) => s + x.amaun, 0);
    if (rm > 0) tj.set(tid, (tj.get(tid) ?? 0) + rm);
  }

  // Yuran pendaftaran dalam bulan kalendar (waktu Malaysia)
  const td = new Map<string, number>();
  const p = b.split(" ");
  const tahun = Number(p[2]), bln = BULAN.indexOf(p[1]) + 1;
  if (tahun && bln) {
    for (const x of lejar) {
      if (x.bulan !== "Yuran pendaftaran" || x.masa == null) continue;
      const m = new Date(x.masa + 8 * 3600e3);
      if (m.getUTCFullYear() === tahun && m.getUTCMonth() + 1 === bln) td.set(x.tempat, (td.get(x.tempat) ?? 0) + x.amaun);
    }
  }

  const baris: B[] = [];
  for (const [tid, t] of tempat) {
    const r = per.get(tid)!;
    const kut = r.wang + (tj.get(tid) ?? 0) + (td.get(tid) ?? 0);
    if (!(r.aktif || kut)) continue;
    baris.push({
      tempat: tid, nama: String(t.nama ?? ""), status: String(t.status ?? ""), aktif: r.aktif, dibayar: r.dibayar,
      belum: r.belum, tertunggak: r.tertunggak, ditaja: r.ditaja, kecuali: r.kecuali, kosong: r.kosong,
      yuran_rm: r.wang, tajaan_rm: tj.get(tid) ?? 0, daftar_rm: td.get(tid) ?? 0, kutipan_rm: kut,
    });
  }
  baris.sort((a, c) => (a.tempat < c.tempat ? -1 : a.tempat > c.tempat ? 1 : 0));
  const j = (f: string) => baris.reduce((s, x) => s + x[f], 0);
  const sasaran = num(tet.target);
  return {
    bulan: b,
    data_setakat: String(d.masa ?? ""),
    kutipan_rm: j("kutipan_rm"), yuran_rm: j("yuran_rm"), tajaan_rm: j("tajaan_rm"), daftar_rm: j("daftar_rm"),
    sasaran_rm: sasaran,
    peratus_sasaran: sasaran ? Math.round(1000 * j("kutipan_rm") / sasaran) / 10 : null,
    pelajar: tot,
    perlu_bayar: tot.aktif - tot.ditaja - tot.kecuali,
    tempat: baris,
    belum_bayar: belum,
  };
}
