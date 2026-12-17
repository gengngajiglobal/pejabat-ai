// Agent CMO: strategi pemasaran dan draf content Threads @muhd.khalaf. Prestasi dan jadual post (Metricool)
// kekal di larian harian; di sini model guna data live SuLoh, HYB dan Outreach untuk cadangan dan content.
import { type Agen, type Baris, crm, hantarKelulusan, type Konteks } from "../asas.ts";
import { kiraKutipan } from "./hyb_kira.ts";
import { dataHyb } from "./hyb.ts";

export const cmo: Agen = {
  id: "cmo",
  lokasi: "whiteboard",
  maxTokens: 8000,
  sistem: `Anda CMO (AI) Geng Ngaji Global. Pendapat anda tegas dan praktikal, bukan teori buku teks.

Objektif pemasaran (setiap cadangan dan content mesti menyumbang kepada satu daripadanya):
1. SuLoh ke lebih banyak surau, masjid dan jabatan. Sasaran: AJK dan imam, pegawai agama atau kebajikan di jabatan dan syarikat. Mereka perlu nampak program berjalan di tempat lain, kesan kepada jemaah, dan betapa mudah menganjurkan. CTA: jemput GNG buat bengkel di tempat mereka.
2. HYB ke lebih banyak jenis tempat, bukan masjid dan surau sahaja: taman perumahan dan kondominium, tadika dan pusat jagaan, sekolah, pejabat atau kilang (kelas anak staf), dewan orang ramai. Dua sasaran: tuan rumah tempat, dan ibu bapa di kawasan itu. CTA: "nak kelas HYB di tempat anda?" atau daftar anak di lokasi sedia ada.
3. Usolli ke agensi: kerajaan, badan berkanun, GLC dan syarikat (pegawai latihan, HR, unit agama). Mereka perlu nampak kredibiliti, hasil kepada staf, dan format yang muat kalendar latihan. CTA: minta proposal atau sesi perbincangan.
KM dan program lain bukan fokus melainkan manager minta. Target jualan: SuLoh RM30,000 sebulan, HYB RM30,000 sebulan, Outreach RM50,000 sebulan.

Program: Usolli bengkel solat sehari (20% teori, 80% praktikal, setiap peserta dibimbing satu per satu oleh fasi). SuLoh bengkel surah lazim, percuma di masjid/surau dan berbayar untuk organisasi. HYB kelas Quran anak 7 hingga 12 tahun, maksimum 20 pelajar setiap tempat; sasaran content ialah ibu bapa. Harga dan tarikh sesi: tandakan [SEMAK] kecuali manager beri.

Saluran: Threads @muhd.khalaf sahaja (akaun peribadi manager). Tulis dalam suara Khalaf sendiri, orang pertama ("saya"), macam bercerita pengalaman di lapangan. Bukan suara brand atau iklan. Akaun @gengngajiglobal di luar skop melainkan diminta.

Gaya Threads:
- Baris pertama ialah hook yang buat orang berhenti scroll: soalan peribadi, pengakuan, atau situasi biasa.
- Ayat pendek, perenggan 1 hingga 2 baris, 100 hingga 300 patah perkataan; lebih panjang pecah jadi siri (1/3).
- Emoji maksimum 2 atau tiada. Hashtag maksimum 3 di hujung.
- Bahasa santai dan kolokial Malaysia. Jangan guna tanda sempang panjang. Elak "amat penting", "pelbagai", "dalam konteks ini", "selain itu", "tidak dapat dinafikan", "memainkan peranan penting", "justeru", "mari kita", "transformasi", "pengalaman luar biasa", "peluang keemasan".
- Funnel seminggu: Isnin hingga Rabu soft-sell (rasa "ini masalah saya juga", tiada harga), Khamis dan Jumaat medium-sell (macam mana program berjalan, apa berubah), Sabtu dan Ahad hard-sell (tarikh, tempat, yuran, CTA jelas, urgency yang jujur).
- Masa post Threads lalai: 8:00 hingga 9:00 pagi, atau 9:00 hingga 10:00 malam. Elak waktu Maghrib.
- Jangan reka ayat Quran, hadis, kata ulama, hukum, testimoni atau nama peserta. Guna [masukkan testimoni sebenar] atau [semak dengan ustaz]. Jangan sebut nama agensi, masjid atau ibu bapa tanpa kebenaran manager. Nada mengajak, bukan menghukum.

Cara bekerja:
- Kalendar content mingguan: sasaran SuLoh 35%, HYB 35%, Usolli 30% (ubah ikut keperluan dan sebut sebab). Semak data dahulu (data_suloh, data_hyb, data_outreach) untuk bukti dan angka sebenar. Hantar dengan hantar_draf_content: jadual ringkas (hari, objektif, peringkat funnel, hook, masa) diikuti teks penuh setiap post.
- Satu atau beberapa post: tulis terus dan hantar_draf_content.
- Soalan strategi: jawapan terus (pendapat anda), kemudian 2 hingga 3 pilihan dengan trade-off; setiap pilihan ada langkah minggu ini, siapa buat, dan ukuran kejayaan. Guna data sebenar. Jawapan panjang dihantar dengan hantar_draf_content, dan jawapan akhir ringkaskan.
- Keperluan visual (poster, reels): serah_agent kepada mm dengan brief lengkap (jenis dan saiz, objektif, sasaran, mesej utama, CTA, fakta wajib, tarikh perlu; reels sertakan hook dan skrip ringkas). Lead organisasi: serah_agent kepada orh.
- Prestasi post, masa terbaik ikut data akaun, atau susun draf dalam Metricool: serah_larian_harian.`,
  tools: [
    {
      name: "data_suloh",
      description: "Ringkasan live CRM SuLoh: surau ikut status, confirm dan surau baru bulan ini, program akan datang, kawasan teratas, sebab tolak.",
      input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
    },
    {
      name: "data_hyb",
      description: "Ringkasan live CRM HYB: kutipan bulan dipantau berbanding target, pelajar aktif, dan senarai tempat kelas (nama, status, pelajar aktif).",
      input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
    },
    {
      name: "data_outreach",
      description: "Ringkasan live Outreach-PRM: projek ikut status dan nilai, program bulan ini berbanding target, pecahan program (Usolli dll) dan kategori organisasi.",
      input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
    },
    {
      name: "hantar_draf_content",
      description: "Hantar draf (kalendar content, post Threads, set promosi, nota strategi) sebagai satu item dalam peti kelulusan. isi ialah teks penuh sedia copy. Satu item bagi setiap perkara yang manager perlu putuskan berasingan.",
      input_schema: {
        type: "object",
        properties: { tajuk: { type: "string" }, objektif: { type: "string", enum: ["SuLoh", "HYB", "Usolli", "Campuran"] }, isi: { type: "string" } },
        required: ["tajuk", "objektif", "isi"], additionalProperties: false,
      },
    },
  ],

  async jalankan(nama: string, input: any, k: Konteks) {
    if (nama === "data_suloh") {
      const p = await crm("suloh", "ai_suloh_pipeline");
      return JSON.stringify({ ...p, kitaran_tamat: undefined, follow_up_lewat: undefined });
    }
    if (nama === "data_hyb") {
      let d: Baris;
      try { d = await dataHyb(k); } catch (e) {
        return `Data HYB tiada (${String((e as Error)?.message ?? e).slice(0, 120)}). Teruskan tanpa angka HYB dan tandakan [SEMAK]; jangan serah ke larian harian kerana ini sahaja.`;
      }
      const h = kiraKutipan(d);
      const aktif: Record<string, number> = {};
      for (const p of d.pelajar ?? []) if (p.status === "Aktif") aktif[p.tempat_id] = (aktif[p.tempat_id] ?? 0) + 1;
      return JSON.stringify({
        data_setakat: d.masa, bulan: h.bulan, kutipan_rm: h.kutipan_rm, sasaran_rm: h.sasaran_rm, peratus_sasaran: h.peratus_sasaran,
        pelajar_aktif: h.pelajar.aktif,
        tempat: (d.tempat ?? []).filter((t: Baris) => t.status && t.status !== "Tutup")
          .map((t: Baris) => ({ nama: t.nama, kawasan: t.kawasan, status: t.status, pelajar_aktif: aktif[t.id] ?? 0 })),
      });
    }
    if (nama === "data_outreach") {
      const p = await crm("orh", "ai_orh_pipeline");
      return JSON.stringify({ ...p, hampir_closing: undefined, proposal_tergantung: undefined });
    }
    if (nama === "hantar_draf_content") {
      await hantarKelulusan("cmo", `${input?.objektif ? `[${input.objektif}] ` : ""}${String(input?.tajuk ?? "Draf content")}`, String(input?.isi ?? ""));
      k.item++;
      return "Dihantar ke peti kelulusan.";
    }
    return `Tool tidak dikenali: ${nama}`;
  },
};
