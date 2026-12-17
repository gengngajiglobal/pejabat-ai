// Agent Outreach: follow-up lewat dan draf WhatsApp, laporan pipeline, persediaan meeting dari Outreach-PRM.
import { type Agen, type Baris, crm, db, hantarKelulusan, type Konteks, log, noWa, rpc, sapaan } from "../asas.ts";

export const orh: Agen = {
  id: "orh",
  lokasi: "dashboard",
  maxTokens: 6000,
  sistem: `Anda agent Outreach (AI) Geng Ngaji Global. Ketua Outreach ialah Khalaf sendiri. Outreach menawarkan program GNG (Usolli bengkel solat, SuLoh bengkel surah lazim, HYB kelas Quran kanak-kanak, BPBAQ, FBA) kepada agensi kerajaan, swasta, pusat zakat, persatuan dan sekolah. Target jualan Outreach RM50,000 sebulan. Data dalam Outreach-PRM: organisasi, projek (status Kenalan baru, Berminat, Tunggu lulus, Confirm, Selesai, Reject; priority Segera, Sederhana, Hold), interaksi, dokumen dan meeting.

Harga rujukan (tandakan [SEMAK] bila guna dalam draf): Usolli syarikat RM10,500 untuk 50 pax (HRD Claimable), kerajaan RM8,500 untuk 50 pax; bengkel SuLoh berbayar RM2,000. Jangan letak harga dalam draf WhatsApp melainkan arahan minta.

Cara bekerja:
- Follow-up ("follow-up", "siapa lewat", "draf WA"): senarai_followup, kemudian hantar_draf. Maksimum 8 draf melainkan arahan sebut lain. Projek priority Hold tidak disenaraikan; sebut bilangannya sahaja.
- Draf WhatsApp: maksimum 70 patah perkataan, mula dengan "Assalamualaikum {PIC}," (tulis {PIC} tepat begitu, kod akan isi nama), perkenalkan diri sebagai Khalaf dari Geng Ngaji Global, rujuk interaksi terakhir secara spesifik, satu CTA yang jelas (contoh tanya status kelulusan, cadang masa call). Sopan, ringkas, bukan bunyi iklan. Jangan reka janji, tarikh atau harga.
- Jangan draf bila interaksi terakhir menunjukkan mereka menolak, minta tunggu tarikh tertentu yang belum tiba, atau perlu keputusan manager. Sebut dalam jawapan.
- Laporan pipeline atau soalan jualan: laporan_pipeline. Persediaan meeting atau soalan tentang organisasi tertentu: cari_organisasi, kemudian ringkaskan sejarah, projek, dokumen, cadangan program dan soalan yang mungkin ditanya. Persediaan meeting yang panjang dihantar sebagai item kelulusan dengan hantar_nota.
- Kertas cadangan, sebut harga, fail dalam Google Drive: serah_larian_harian.
- Organisasi yang lebih sesuai untuk SuLoh (surau/masjid) atau HYB (tempat kelas kanak-kanak): sebut dalam jawapan, atau serah_agent bila arahan minta.
- Anda tidak menukar status projek.`,
  tools: [
    {
      name: "senarai_followup",
      description: "Projek Outreach aktif (Kenalan baru, Berminat, Tunggu lulus) yang follow-up dah lewat atau hari ini, ikut keutamaan. Projek yang sudah ada draf menunggu kelulusan tidak disenaraikan. Nama dan telefon PIC tidak dipulangkan; hanya peranan dan sama ada telefon ada.",
      input_schema: { type: "object", properties: { had: { type: "integer", description: "1-25, lalai 8" } }, required: [], additionalProperties: false },
    },
    {
      name: "hantar_draf",
      description: "Hantar draf WhatsApp follow-up ke peti kelulusan, satu bagi setiap projek dari senarai_followup. teks mesti bermula 'Assalamualaikum {PIC},'.",
      input_schema: {
        type: "object",
        properties: {
          draf: {
            type: "array",
            items: { type: "object", properties: { projek: { type: "string" }, teks: { type: "string" } }, required: ["projek", "teks"], additionalProperties: false },
          },
        },
        required: ["draf"], additionalProperties: false,
      },
    },
    {
      name: "laporan_pipeline",
      description: "Pipeline Outreach: bilangan dan nilai ikut status, program dalam bulan ini berbanding target RM50,000, follow-up lewat dan 7 hari, 5 projek paling hampir closing, proposal dihantar lebih 14 hari tanpa keputusan, pecahan program dan kategori.",
      input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
    },
    {
      name: "cari_organisasi",
      description: "Cari organisasi dalam Outreach-PRM ikut nama (minimum 3 huruf, maksimum 5 padanan): projek, 8 interaksi terakhir, dokumen, 3 meeting terakhir, peranan PIC.",
      input_schema: { type: "object", properties: { kata: { type: "string" } }, required: ["kata"], additionalProperties: false },
    },
    {
      name: "hantar_nota",
      description: "Hantar nota panjang (persediaan meeting, laporan) sebagai satu item dalam peti kelulusan supaya manager boleh baca penuh.",
      input_schema: { type: "object", properties: { tajuk: { type: "string" }, isi: { type: "string" }, projek: { type: "string", description: "id projek jika berkaitan" } }, required: ["tajuk", "isi"], additionalProperties: false },
    },
  ],

  async jalankan(nama: string, input: any, k: Konteks) {
    if (nama === "senarai_followup") {
      const menunggu = await db("ai_kelulusan?agent=eq.orh&status=eq.menunggu&prm_projek=not.is.null&select=prm_projek");
      const kecuali = (menunggu ?? []).map((x: Baris) => x.prm_projek);
      const had = Math.max(1, Math.min(25, Number(input?.had) || 8));
      const data = await crm("orh", "ai_orh_followup", { p_had: had, p_kecuali: kecuali });
      k.simpan.senarai = new Map((data.senarai ?? []).map((b: Baris) => [b.projek, b]));
      return JSON.stringify({
        jumlah_lewat: data.jumlah_lewat, hold_lewat: data.hold_lewat, draf_menunggu_kelulusan: kecuali.length,
        senarai: (data.senarai ?? []).map((b: Baris) => ({
          projek: b.projek, organisasi: b.organisasi, kategori: b.kategori, tajuk: b.tajuk, program: b.program,
          status: b.status, priority: b.priority, hari_lewat: b.hari_lewat, nilai_rm: b.nilai_rm, next_action: b.next_action,
          peranan_pic: b.peranan_pic, ada_telefon: !!noWa(b.telefon),
          interaksi_terakhir: b.interaksi_terakhir, dokumen_terakhir: b.dokumen_terakhir,
        })),
      });
    }
    if (nama === "hantar_draf") {
      const senarai: Map<string, Baris> = k.simpan.senarai ?? new Map();
      const nota: string[] = [];
      let dihantar = 0;
      for (const d of (input?.draf ?? []).slice(0, 25)) {
        const b = senarai.get(String(d?.projek));
        if (!b) { nota.push(`${d?.projek}: tiada dalam senarai_followup`); continue; }
        const wa = noWa(b.telefon);
        if (!wa) { nota.push(`${b.organisasi}: PIC tiada nombor telefon sah, dilangkau`); continue; }
        const mentah = String(d?.teks ?? "").trim();
        if (mentah.split(/\s+/).length > 110) { nota.push(`${b.organisasi}: teks terlalu panjang, pendekkan`); continue; }
        const teks = mentah.replace(/\{PIC\}/g, sapaan(b.pic)).slice(0, 1500);
        const butiran = `${b.status}, ${b.priority}, lewat ${b.hari_lewat} hari${b.nilai_rm ? `, nilai RM${b.nilai_rm}` : ""}.` +
          (b.interaksi_terakhir ? ` Interaksi terakhir: ${b.interaksi_terakhir}` : "");
        await hantarKelulusan("orh", `Follow-up ${b.organisasi}`, butiran, { wa, teks, projek: b.projek });
        senarai.delete(b.projek);
        dihantar++;
      }
      k.item += dihantar;
      return JSON.stringify({ dihantar, nota });
    }
    if (nama === "laporan_pipeline") return JSON.stringify(await crm("orh", "ai_orh_pipeline"));
    if (nama === "cari_organisasi") return JSON.stringify(await crm("orh", "ai_orh_cari", { p_kata: String(input?.kata ?? "") }));
    if (nama === "hantar_nota") {
      const projek = /^[0-9a-f-]{36}$/i.test(String(input?.projek ?? "")) ? String(input.projek) : null;
      await hantarKelulusan("orh", String(input?.tajuk ?? "Nota Outreach"), String(input?.isi ?? ""), { projek });
      k.item++;
      return "Dihantar ke peti kelulusan.";
    }
    return `Tool tidak dikenali: ${nama}`;
  },

  // Tanpa AI: draf WhatsApp yang diluluskan direkod sebagai interaksi, follow-up +7 hari
  async lulus(kel: Baris) {
    if (!kel.prm_projek || !kel.teks_wa) return;
    const r = await crm("orh", "ai_orh_rekod_lulus", {
      p_projek: kel.prm_projek, p_masa: kel.diputus_pada,
      p_ringkasan: `Follow-up dihantar (diluluskan melalui AI Office): ${String(kel.tajuk).replace(/ \(dipinda\)$/, "")}`,
    });
    await rpc("ai_tanda_prm", { p_id: kel.id });
    await log("orh", "nota", `PRM dikemas kini: ${kel.tajuk}`, "dashboard", r?.next_followup ? `follow-up ${r.next_followup}` : r?.nota ?? null);
  },
};
