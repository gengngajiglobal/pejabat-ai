// Laporan mingguan Pejabat AI: angka terus dari CRM dan GNG-Hub, tanpa model (tiada kos token, tiada angka direka).
// Dipanggil oleh pg_cron (Jumaat petang) melalui agent-api dengan body {"jadual":"laporan_minggu"}.
import { type Baris, BULAN, crm, db, log } from "./asas.ts";
import { kiraKutipan, normalBulan } from "./agen/hyb_kira.ts";

const RM = (n: unknown) => "RM" + Math.round(Number(n) || 0).toLocaleString("en-MY");
const myt = (ms = Date.now()) => new Date(ms + 8 * 3600e3);
const tkh = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
const bulanTeks = (d: Date) => `${BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
const beza = (kini: number, dulu: unknown) => {
  if (dulu === undefined || dulu === null) return "";
  const b = kini - Number(dulu);
  return b === 0 ? " (sama dengan minggu lepas)" : ` (${b > 0 ? "+" : "-"}${Math.abs(b).toLocaleString("en-MY")} dari minggu lepas)`;
};

async function bahagian(nama: string, f: () => Promise<string[]>): Promise<string[]> {
  try { return await f(); } catch (e) {
    console.error("laporan", nama, e);
    return [`${nama}: data tak dapat dibaca (${String((e as Error)?.message ?? e).slice(0, 120)})`];
  }
}

export async function bina(): Promise<{ teks: string; data: Baris }> {
  const kini = myt(), awal = myt(Date.now() - 7 * 864e5);
  const dulu: Baris = (await db("ai_laporan?select=data&order=dibuat.desc&limit=1").catch(() => []))?.[0]?.data ?? {};
  const data: Baris = {};

  const hyb = await bahagian("HYB", async () => {
    const h = kiraKutipan(await crm("hyb", "ai_hyb_data", { p_bulan: normalBulan(bulanTeks(kini)) }));
    const lepas = new Date(Date.UTC(kini.getUTCFullYear(), kini.getUTCMonth() - 1, 1));
    const hl = await crm("hyb", "ai_hyb_data", { p_bulan: normalBulan(bulanTeks(lepas)) }).then(kiraKutipan).catch(() => null);
    const p = h.pelajar as Baris, bayar = Number(p.dibayar) || 0;
    data.hyb = { kutipan: h.kutipan_rm, dibayar: bayar, aktif: p.aktif };
    return [
      `HYB (${h.bulan.replace(/^Yuran /, "")})`,
      `- Kutipan ${RM(h.kutipan_rm)}${h.sasaran_rm ? `, ${h.peratus_sasaran}% daripada target ${RM(h.sasaran_rm)}` : ""}${beza(h.kutipan_rm, dulu.hyb?.kutipan)}`,
      `- Yuran ${RM(h.yuran_rm)}, tajaan ${RM(h.tajaan_rm)}, pendaftaran ${RM(h.daftar_rm)}`,
      `- ${bayar} daripada ${h.perlu_bayar} pelajar yang perlu bayar dah bayar; ${h.belum_bayar.length} belum`,
      `- Pelajar aktif ${p.aktif}${beza(p.aktif, dulu.hyb?.aktif)}`,
      ...(hl ? [`- ${hl.bulan.replace(/^Yuran /, "")} penuh: ${RM(hl.kutipan_rm)}`] : []),
    ];
  });

  const suloh = await bahagian("SuLoh", async () => {
    const s: Baris = await crm("suloh", "ai_suloh_pipeline");
    const st: Baris = s.status ?? {};
    const aktif = ["Kenalan baru", "Berminat", "Tunggu lulus"].reduce((n, k) => n + (Number(st[k]) || 0), 0);
    const prog: Baris[] = s.program_akan_datang ?? [];
    data.suloh = { aktif, confirm_bulan: s.confirm_bulan_ini, lewat: s.follow_up_lewat };
    return [
      "SuLoh",
      `- Bulan ini: ${s.confirm_bulan_ini} confirm, ${s.reject_bulan_ini} reject, ${s.surau_baru_bulan_ini} surau baru`,
      `- Dalam pipeline ${aktif} (Tunggu lulus ${st["Tunggu lulus"] ?? 0}, Berminat ${st["Berminat"] ?? 0}, Kenalan baru ${st["Kenalan baru"] ?? 0})`,
      `- Follow-up lewat ${s.follow_up_lewat}${beza(Number(s.follow_up_lewat), dulu.suloh?.lewat)}, perlu dalam 7 hari ${s.follow_up_7_hari}`,
      ...(Number(s.kitaran_tamat_jumlah) ? [`- ${s.kitaran_tamat_jumlah} surau dah habis kitaran follow-up, perlu keputusan`] : []),
      prog.length ? `- Program akan datang: ${prog.slice(0, 3).map((x) => `${x.surau} ${tkh(new Date(x.tarikh))}`).join("; ")}${prog.length > 3 ? ` (+${prog.length - 3} lagi)` : ""}` : "- Tiada program SuLoh dijadualkan",
    ];
  });

  const orh = await bahagian("Outreach", async () => {
    const o: Baris = await crm("orh", "ai_orh_pipeline");
    const pb: Baris = o.program_bulan_ini ?? {};
    const st = new Map<string, Baris>((o.ikut_status ?? []).map((x: Baris) => [x.status, x]));
    const tl = st.get("Tunggu lulus") ?? {}, bm = st.get("Berminat") ?? {};
    const sasaran = Number(o.target_bulanan_rm) || 0, nilai = Number(pb.nilai_rm) || 0;
    const hampir: Baris[] = o.hampir_closing ?? [];
    data.orh = { nilai_bulan: nilai, lewat: o.follow_up_lewat };
    return [
      "Outreach",
      `- Program bulan ini: ${pb.bil ?? 0} (${RM(nilai)}${sasaran ? `, ${Math.round(100 * nilai / sasaran)}% daripada target ${RM(sasaran)}` : ""})`,
      `- Tunggu lulus ${tl.bil ?? 0} (${RM(tl.nilai_rm)}), Berminat ${bm.bil ?? 0} (${RM(bm.nilai_rm)})`,
      `- Follow-up lewat ${o.follow_up_lewat}${beza(Number(o.follow_up_lewat), dulu.orh?.lewat)}, tiada tarikh follow-up ${o.tiada_tarikh_follow_up}`,
      ...((o.proposal_tergantung ?? []).length ? [`- ${(o.proposal_tergantung as Baris[]).length} proposal senyap lebih 14 hari`] : []),
      ...(hampir.length ? [`- Hampir closing: ${hampir.slice(0, 3).map((x) => `${x.organisasi} (${x.status}${x.nilai_rm ? ", " + RM(x.nilai_rm) : ""})`).join("; ")}`] : []),
    ];
  });

  const pejabat = await bahagian("Pejabat AI", async () => {
    const sejak = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 19) + "Z";
    const arh: Baris[] = await db(`ai_arahan?select=status,created_at&created_at=gte.${sejak}`);
    const tunggu: Baris[] = await db("ai_arahan?select=created_at&status=in.(baru,sedang)&order=created_at.asc");
    const kel: Baris[] = await db(`ai_kelulusan?select=status,created_at&or=(created_at.gte.${sejak},status.eq.menunggu)`);
    const kos: Baris[] = await db(`ai_api_kos?select=hari,panggilan,kos_usd&hari=gte.${tkh(awal).split("/").reverse().join("-")}`);
    const awalBulan = `${kini.getUTCFullYear()}-${String(kini.getUTCMonth() + 1).padStart(2, "0")}-01`;
    const kosBulan: Baris[] = await db(`ai_api_kos?select=kos_usd&hari=gte.${awalBulan}`);
    const n = (a: Baris[], s: string) => a.filter((x) => x.status === s).length;
    const baru = kel.filter((x) => x.created_at >= sejak);
    const menunggu = kel.filter((x) => x.status === "menunggu");
    const usd = (a: Baris[]) => a.reduce((s, x) => s + (Number(x.kos_usd) || 0), 0);
    const hariLama = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
    return [
      "Pejabat AI (7 hari)",
      `- Arahan: ${arh.length} diberi, ${n(arh, "siap")} siap, ${n(arh, "gagal")} gagal; ${tunggu.length} masih menunggu${tunggu.length ? ` (paling lama ${hariLama(tunggu[0].created_at)} hari)` : ""}`,
      `- Kelulusan: ${baru.length} draf masuk, ${n(baru, "lulus")} diluluskan, ${n(baru, "pinda")} dipinda; ${menunggu.length} masih menunggu ustaz`,
      `- Kos API: USD ${usd(kos).toFixed(2)} minggu ini (${kos.reduce((s, x) => s + (Number(x.panggilan) || 0), 0)} panggilan), USD ${usd(kosBulan).toFixed(2)} bulan ini daripada bajet USD 5`,
    ];
  });

  const teks = [
    `Laporan mingguan GNG, ${tkh(awal)} hingga ${tkh(kini)}`,
    "", ...hyb, "", ...suloh, "", ...orh, "", ...pejabat,
    "", "Angka live dari CRM. Hasil bengkel SuLoh (Sheet RINGKASAN) tiada dalam laporan ini.",
  ].join("\n");
  return { teks, data };
}

export async function laporanMinggu() {
  const { teks, data } = await bina();
  await db("ai_laporan", { method: "POST", body: JSON.stringify({ jenis: "minggu", teks, data }), headers: { Prefer: "return=minimal" } });
  const token = (Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "").trim();
  const chats: Baris[] = await db("ai_telegram?select=chat_id");
  let dihantar = 0;
  if (token) {
    for (const c of chats) {
      const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: c.chat_id, text: teks.slice(0, 4000), disable_web_page_preview: true }),
      });
      if (r.ok) dihantar++; else console.error("laporan tg", await r.text());
    }
  }
  await log("sistem", "nota", `Laporan mingguan siap${dihantar ? ", dihantar ke Telegram" : ""}`, "meja", teks.slice(0, 4000));
}
