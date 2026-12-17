// Agent SSG / HYB: kutipan, siapa belum bayar, pelajar dan prestasi tempat. Baca sahaja, data live CRM HYB.
import { type Agen, type Baris, crm, hantarKelulusan, hariIni, type Konteks } from "../asas.ts";
import { kiraKutipan, normalBulan } from "./hyb_kira.ts";

export async function dataHyb(k: Konteks, bulan?: string): Promise<Baris> {
  const b = bulan ? normalBulan(bulan) : null;
  const kunci = b ?? "_";
  k.simpan.data ??= {};
  k.simpan.data[kunci] ??= await crm("hyb", "ai_hyb_data", { p_bulan: b });
  return k.simpan.data[kunci];
}

export const hyb: Agen = {
  id: "hyb",
  lokasi: "dashboard",
  sistem: `Anda agent SSG / HYB (AI) Geng Ngaji Global. Ketua HYB ialah Ridzwan. HYB (Halaqah Ya Bunayya) ialah kelas Quran kanak-kanak di masjid, surau dan tempat lain (tempat HYB-Txx); yuran bulanan dikutip daripada ibu bapa, sesetengah pelajar ditaja. Anda baca dan lapor sahaja; anda tidak mengubah CRM HYB. Data dari tool adalah live dari CRM.

Cara bekerja:
- Kutipan atau collection bulan X: kutipan. Bulan tak disebut: bulan semasa, dan sebut andaian. Soalan "berapa total collection" tanpa bulan: jawab bulan semasa dan bulan lepas.
- Jawapan kutipan: jumlah RM, pecahan (yuran, tajaan, pendaftaran), peratus target, dan berapa daripada pelajar yang perlu bayar dah bayar. Bentuk: "Kutipan HYB <bulan>: RM<jumlah> (yuran RM<a>, tajaan RM<b>, pendaftaran RM<c>), <p>% daripada target RM<target>. <n> daripada <m> pelajar yang perlu bayar dah bayar (<q>%); <m-n> belum. Data live <masa>."
- Siapa belum bayar: belum_bayar (bilangan ikut tempat dan ID pelajar; nama ada dalam CRM).
- Pelajar aktif, baru daftar, berhenti: pelajar. Prestasi tempat: kutipan (ada pecahan setiap tempat dan laporan kelas 30 hari).
- Laporan panjang (jadual setiap tempat): hantar_laporan supaya manager boleh baca penuh, dan jawapan akhir ringkaskan angka utama.
- Draf peringatan yuran kepada ibu bapa perlukan nama dan telefon: serah_larian_harian.
- Wang dalam RM tanpa sen. Jangan jumlahkan sendiri; guna angka dari tool.`,
  tools: [
    {
      name: "kutipan",
      description: "Kutipan HYB untuk satu bulan, dikira dengan formula yang sama dengan dashboard CRM: jumlah, yuran, tajaan, pendaftaran, target, bilangan pelajar ikut status yuran, dan jadual setiap tempat termasuk laporan kelas 30 hari.",
      input_schema: { type: "object", properties: { bulan: { type: "string", description: "contoh 'Nov 2026'; kosong = bulan dipantau dalam tetapan CRM" } }, required: [], additionalProperties: false },
    },
    {
      name: "belum_bayar",
      description: "Pelajar aktif yang belum bayar, tertunggak atau tiada status yuran untuk bulan itu: bilangan ikut tempat dan senarai ID pelajar.",
      input_schema: { type: "object", properties: { bulan: { type: "string" }, tempat: { type: "string", description: "ID HYB-Txx atau sebahagian nama tempat (pilihan)" } }, required: [], additionalProperties: false },
    },
    {
      name: "pelajar",
      description: "Statistik pelajar: bilangan ikut status (Aktif, Daftar, Lead, Berhenti) dan tempat, baru daftar dan berhenti dalam tempoh (dengan sebab).",
      input_schema: { type: "object", properties: { dari: { type: "string", description: "YYYY-MM-DD, lalai awal bulan semasa" }, hingga: { type: "string", description: "YYYY-MM-DD, lalai hari ini" } }, required: [], additionalProperties: false },
    },
    {
      name: "hantar_laporan",
      description: "Hantar laporan panjang sebagai satu item dalam peti kelulusan supaya manager boleh baca penuh.",
      input_schema: { type: "object", properties: { tajuk: { type: "string" }, isi: { type: "string" } }, required: ["tajuk", "isi"], additionalProperties: false },
    },
  ],

  async jalankan(nama: string, input: any, k: Konteks) {
    if (nama === "kutipan") {
      const d = await dataHyb(k, input?.bulan);
      const h = kiraKutipan(d);
      const kelas = new Map((d.laporan_kelas_30_hari ?? []).map((x: Baris) => [x.tempat_id, x]));
      return JSON.stringify({
        ...h,
        belum_bayar: undefined,
        bulan_ada: (d.bulan_ada ?? []).slice(-6),
        tempat: h.tempat.map((t) => ({ ...t, kelas_30_hari: kelas.get(t.tempat) ?? null })),
        nota: "data live dari CRM HYB",
      });
    }
    if (nama === "belum_bayar") {
      const h = kiraKutipan(await dataHyb(k, input?.bulan));
      const cari = String(input?.tempat ?? "").trim().toLowerCase();
      const nama_t = new Map(h.tempat.map((t) => [t.tempat, t.nama]));
      const senarai = h.belum_bayar.filter((x: Baris) =>
        !cari || x.tempat.toLowerCase() === cari || String(nama_t.get(x.tempat) ?? "").toLowerCase().includes(cari));
      const ikut: Record<string, Baris> = {};
      for (const x of senarai) {
        ikut[x.tempat] ??= { tempat: x.tempat, nama: nama_t.get(x.tempat), bil: 0, pelajar: [] };
        ikut[x.tempat].bil++;
        ikut[x.tempat].pelajar.push(`${x.pelajar} (${x.status})`);
      }
      return JSON.stringify({ bulan: h.bulan, jumlah: senarai.length, perlu_bayar: h.perlu_bayar, dibayar: h.pelajar.dibayar, ikut_tempat: Object.values(ikut) });
    }
    if (nama === "pelajar") {
      const d = await dataHyb(k);
      const awal = hariIni().slice(0, 8) + "01";
      const dari = /^\d{4}-\d{2}-\d{2}$/.test(input?.dari ?? "") ? input.dari : awal;
      const hingga = /^\d{4}-\d{2}-\d{2}$/.test(input?.hingga ?? "") ? input.hingga : hariIni();
      const nama_t = new Map((d.tempat ?? []).map((t: Baris) => [t.id, t.nama]));
      const ikutStatus: Record<string, number> = {}, aktifTempat: Record<string, number> = {}, sebab: Record<string, number> = {};
      let baru = 0, berhenti = 0;
      for (const p of d.pelajar ?? []) {
        ikutStatus[p.status || "(kosong)"] = (ikutStatus[p.status || "(kosong)"] ?? 0) + 1;
        if (p.status === "Aktif") { const n = String(nama_t.get(p.tempat_id) ?? p.tempat_id ?? "tiada tempat"); aktifTempat[n] = (aktifTempat[n] ?? 0) + 1; }
        if (p.tarikh_daftar && p.tarikh_daftar >= dari && p.tarikh_daftar <= hingga) baru++;
        if (p.tarikh_berhenti && p.tarikh_berhenti >= dari && p.tarikh_berhenti <= hingga) {
          berhenti++;
          const s = String(p.sebab_berhenti || "tiada sebab"); sebab[s] = (sebab[s] ?? 0) + 1;
        }
      }
      return JSON.stringify({ data_setakat: d.masa, tempoh: { dari, hingga }, ikut_status: ikutStatus, aktif_ikut_tempat: aktifTempat, baru_daftar: baru, berhenti, sebab_berhenti: sebab });
    }
    if (nama === "hantar_laporan") {
      await hantarKelulusan("hyb", String(input?.tajuk ?? "Laporan HYB"), String(input?.isi ?? ""));
      k.item++;
      return "Dihantar ke peti kelulusan.";
    }
    return `Tool tidak dikenali: ${nama}`;
  },
};
