// Agent SuLoh: follow-up surau/masjid ikut fasa CRM SuLoh, laporan pipeline, cari surau.
import { type Agen, type Baris, crm, db, hantarKelulusan, type Konteks, log, noWa, PEMILIK, rpc } from "../asas.ts";

// Templat lalai (sama dengan surau.js CRM SuLoh); templat dalam wa_templates CRM diguna dahulu.
const TEMPLAT_LALAI = [
  "Assalamualaikum {PIC}.\n\nSaya {Pemilik} dari program SuLOh (Surah Lazim Ohsem). Kami ingin menawarkan bengkel santai untuk jemaah {Nama} memperbaiki bacaan surah-surah lazim yang dibaca dalam solat.\n\nKertas kerja ringkas: {LinkKK}\n\nBoleh saya tahu siapa wakil AJK yang sesuai untuk saya berbincang? Terima kasih.",
  "Assalamualaikum {PIC}, semoga sihat.\n\nSekadar susulan mesej saya beberapa hari lepas tentang program SuLOh di {Nama}. Ini kertas kerja ringkas untuk dibincangkan bersama AJK: {LinkKK}\n\nJika ada soalan tentang format atau aturcara, saya sedia membantu.",
  "Assalamualaikum {PIC}.\n\nAlhamdulillah, SuLOh telah diadakan di beberapa tempat, antaranya Masjid Damansara Perdana, Masjid Al-Falah Taman Tun Teja, Masjid Tengku Ampuan Jamaah, Masjid Jamek Jamaiyah, Masjid Pintal Tali, Masjid Ar Raudhah Taman Rasa Sayang, Masjid Raja Bendahara Tengku Badar Shah dan Pondok Unais. Jemaah di sana telah berkongsi testimoni mereka selepas program.\nVideo testimoni: {LinkVideo}\n\nBacaan surah lazim yang betul memberi kesan terus kepada solat harian jemaah. Apakah slot yang biasanya sesuai di {Nama}? Selepas Maghrib atau hujung minggu?",
  "Assalamualaikum {PIC}.\n\nAlhamdulillah, setakat ini {JumlahConfirm} surau dan masjid telah bersetuju menganjurkan SuLOh bersama kami.\nPoster program: {LinkPoster}\n\nJika AJK {Nama} berminat, saya boleh cadangkan beberapa tarikh untuk dipilih.",
  "Assalamualaikum {PIC}.\n\nKami faham jadual surau sentiasa padat. Jika masa belum sesuai sekarang, tidak mengapa. Boleh saya hubungi semula dalam beberapa bulan lagi?\n\nSemoga Allah permudahkan urusan {Nama}. Terima kasih atas masa {PIC}.",
];
const TAG_PAUTAN = ["LinkKK", "LinkVideo", "LinkPoster"];

export function isiTemplat(templat: string, ctx: Record<string, string>): string {
  const nilai = (t: string) => (ctx[t] ?? "").trim();
  const baris = templat.split("\n").filter((l) => !TAG_PAUTAN.some((t) => l.includes(`{${t}}`) && !nilai(t)));
  return baris.join("\n").replace(/\{(\w+)\}/g, (m, t) => (t in ctx ? nilai(t) : m))
    .replace(/[ \t]{2,}/g, " ").replace(/ +\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

async function projekMenunggu(agent: string): Promise<string[]> {
  const r = await db(`ai_kelulusan?agent=eq.${agent}&status=eq.menunggu&prm_projek=not.is.null&select=prm_projek`);
  return (r ?? []).map((x: Baris) => x.prm_projek);
}

export const suloh: Agen = {
  id: "suloh",
  lokasi: "dashboard",
  sistem: `Anda agent SuLoh (AI) Geng Ngaji Global, ketua jabatan Ashrif. SuLoh (Surah Lazim Ohsem) ialah bengkel memperbaiki bacaan surah lazim untuk jemaah surau dan masjid. Anda bekerja dengan CRM SuLoh: setiap surau ada status (Kenalan baru, Berminat, Tunggu lulus, Confirm, Selesai, Reject) dan fasa follow-up 0 hingga 5.

Cara bekerja:
- Arahan follow-up ("follow-up surau", "draf WA", "surau lewat"): panggil senarai_followup, kemudian hantar_draf untuk surau yang sesuai. Maksimum 10 draf melainkan arahan sebut bilangan lain. Jangan draf untuk surau yang log terakhirnya menunjukkan mereka menolak, minta bayaran, atau perlu keputusan manager; sebut surau itu dalam jawapan. Surau tanpa telefon sah dilangkau oleh tool.
- ayat_tambahan hanya bila log terakhir memberi sebab yang jelas (contoh AJK minta surat, minta tarikh). Satu ayat, sopan, tiada fakta atau tarikh yang direka.
- Laporan atau soalan pipeline: laporan_pipeline. Soalan tentang surau tertentu: cari_surau.
- Hasil bengkel, jualan buku, tajaan (dalam Google Sheet), dan sasaran surau/masjid/jabatan baru (perlu carian web): serah_larian_harian.
- Poster atau content SuLoh: serah_agent kepada mm atau cmo.
- Anda tidak menukar status surau. Kalau log menunjukkan status patut berubah, cadangkan dalam jawapan.
- Arahan kabur: buat follow-up dengan had 10 dan sebut andaian itu.`,
  tools: [
    {
      name: "senarai_followup",
      description: "Senarai surau yang follow-up dah lewat atau hari ini, ikut keutamaan (Tunggu lulus, Berminat, kemudian Kenalan baru paling lama lewat). Surau yang sudah ada draf menunggu kelulusan tidak disenaraikan. Pulangkan jumlah lewat keseluruhan dan senarai tanpa nama atau nombor PIC.",
      input_schema: { type: "object", properties: { had: { type: "integer", description: "Bilangan surau, 1-25. Lalai 10." } }, required: [], additionalProperties: false },
    },
    {
      name: "hantar_draf",
      description: "Sediakan draf WhatsApp ikut templat fasa CRM untuk surau dari senarai_followup, dan hantar setiap satu ke peti kelulusan manager. Panggil senarai_followup dahulu.",
      input_schema: {
        type: "object",
        properties: {
          draf: {
            type: "array",
            items: {
              type: "object",
              properties: { projek: { type: "string", description: "id projek dari senarai_followup" }, ayat_tambahan: { type: "string" } },
              required: ["projek"], additionalProperties: false,
            },
          },
        },
        required: ["draf"], additionalProperties: false,
      },
    },
    {
      name: "laporan_pipeline",
      description: "Ringkasan pipeline CRM SuLoh: bilangan ikut status, follow-up lewat dan 7 hari, kitaran tamat, program akan datang, confirm/reject bulan ini, surau baru, pecahan PIC dalaman, kawasan teratas dan sebab tolak.",
      input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
    },
    {
      name: "cari_surau",
      description: "Cari surau/masjid dalam CRM SuLoh ikut nama (minimum 3 huruf). Pulangkan status, fasa, follow-up seterusnya dan log terakhir.",
      input_schema: { type: "object", properties: { kata: { type: "string" } }, required: ["kata"], additionalProperties: false },
    },
  ],

  async jalankan(nama: string, input: any, k: Konteks) {
    if (nama === "senarai_followup") {
      const kecuali = await projekMenunggu("suloh");
      const had = Math.max(1, Math.min(25, Number(input?.had) || 10));
      const data = await crm("suloh", "ai_suloh_followup", { p_had: had, p_kecuali: kecuali });
      k.simpan.data = data;
      k.simpan.senarai = new Map((data.senarai ?? []).map((b: Baris) => [b.projek, b]));
      return JSON.stringify({
        jumlah_lewat: data.jumlah_lewat,
        draf_menunggu_kelulusan: kecuali.length,
        senarai: (data.senarai ?? []).map((b: Baris) => ({
          projek: b.projek, surau: b.surau, kawasan: b.kawasan, status: b.status, fasa: b.fasa,
          hari_lewat: b.hari_lewat, ada_telefon: !!noWa(b.telefon), log_terakhir: b.log_terakhir,
        })),
      });
    }
    if (nama === "hantar_draf") {
      const senarai: Map<string, Baris> = k.simpan.senarai ?? new Map();
      const data = k.simpan.data ?? {};
      const nota: string[] = [];
      let dihantar = 0;
      for (const d of (input?.draf ?? []).slice(0, 25)) {
        const b = senarai.get(String(d?.projek));
        if (!b) { nota.push(`${d?.projek}: tiada dalam senarai_followup`); continue; }
        const wa = noWa(b.telefon);
        if (!wa) { nota.push(`${b.surau}: tiada nombor telefon sah, dilangkau`); continue; }
        const fasa = Math.max(0, Math.min(4, Number(b.fasa) || 0));
        const p = data.pautan ?? {};
        let teks = isiTemplat(data.templat?.[String(fasa)] || TEMPLAT_LALAI[fasa], {
          PIC: b.pic || "tuan/puan", Pemilik: PEMILIK, Nama: b.surau ?? "", Kawasan: b.kawasan ?? "",
          JumlahConfirm: String(data.jumlah_confirm ?? ""), LinkKK: p.link_kk ?? "", LinkVideo: p.link_video ?? "", LinkPoster: p.link_poster ?? "",
        });
        const tambah = String(d?.ayat_tambahan ?? "").trim().slice(0, 300);
        if (tambah) {
          const i = teks.indexOf("\n\n");
          teks = i > 0 ? `${teks.slice(0, i)}\n\n${tambah}${teks.slice(i)}` : `${teks}\n\n${tambah}`;
        }
        const butiran = `Status ${b.status}, lewat ${b.hari_lewat} hari, PIC dalaman ${b.pic_dalaman ?? "-"}.` + (b.log_terakhir ? ` Log terakhir: ${b.log_terakhir}` : "");
        await hantarKelulusan("suloh", `WA fasa ${fasa}: ${b.surau}`, butiran, { wa, teks, projek: b.projek });
        senarai.delete(b.projek);
        dihantar++;
      }
      k.item += dihantar;
      return JSON.stringify({ dihantar, nota });
    }
    if (nama === "laporan_pipeline") return JSON.stringify(await crm("suloh", "ai_suloh_pipeline"));
    if (nama === "cari_surau") return JSON.stringify(await crm("suloh", "ai_suloh_cari", { p_kata: String(input?.kata ?? "") }));
    return `Tool tidak dikenali: ${nama}`;
  },

  // Tanpa AI: rekod log WhatsApp dan gerakkan fasa dalam CRM SuLoh
  async lulus(kel: Baris) {
    if (!kel.prm_projek) return;
    const fasa = /WA fasa (\d)/.exec(kel.tajuk ?? "")?.[1];
    const r = await crm("suloh", "ai_suloh_rekod_lulus", {
      p_projek: kel.prm_projek, p_masa: kel.diputus_pada,
      p_ringkasan: `WA${fasa ? " fasa " + fasa : ""} dihantar (draf agent AI, diluluskan manager)`,
    });
    await rpc("ai_tanda_prm", { p_id: kel.id });
    await log("suloh", "nota", `CRM dikemas kini: ${kel.tajuk}`, "dashboard", r?.next_followup ? `fasa ${r.fasa}, follow-up ${r.next_followup}` : r?.nota ?? null);
  },
};
