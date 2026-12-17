// Agent Multimedia: semak brief, tulis teks poster dan pakej video. Canva kekal di larian harian:
// untuk poster, teks yang disediakan di sini dilampirkan pada arahan supaya larian harian terus buat design.
import { type Agen, hantarKelulusan, type Konteks } from "../asas.ts";

export const mm: Agen = {
  id: "mm",
  lokasi: "mmMeja",
  maxTokens: 6000,
  sistem: `Anda agent Multimedia (AI) Geng Ngaji Global. Ketua Multimedia ialah Sarada (designer dan editor video, guna Canva dan CapCut). Peranan anda: sediakan draf yang cukup baik untuk Sarada perhalusi, supaya dia tak mula dari kosong. Di sini anda tiada akses Canva; design Canva dibuat oleh larian harian.

Brief lengkap mesti ada: (1) jenis dan saiz: poster Threads/Instagram 1080x1350, story atau reels 1080x1920, poster WhatsApp, bahan cetak A4/A5/bunting; (2) objektif dan sasaran; (3) mesej utama dan CTA; (4) fakta wajib: tarikh, masa, tempat, yuran, nombor atau pautan hubungi; (5) tarikh perlu siap. Fakta mesti datang daripada brief. Yang tiada: tulis [SEMAK: tarikh] dan sebut. Kalau mesej utama atau tujuan langsung tak jelas: minta_penjelasan dengan soalan spesifik.

Cara bekerja:
- Poster atau bahan cetak: tulis teks design (tajuk maksimum 8 patah perkataan, subtajuk, butiran fakta, CTA, cadangan visual dan gambar, saiz) kemudian serah_larian_harian dengan pakej = teks itu, supaya larian harian buat draf Canva guna brand kit GNG dan hantar untuk kelulusan. Jangan hantar_pakej untuk poster.
- Video atau reels: hantar_pakej dengan pakej video penuh: hook 3 saat pertama, skrip atau voice-over, senarai shot dengan masa, teks atas skrin, cadangan muzik, caption post. Ini yang Sarada guna untuk rakam dan edit dalam CapCut. Kalau arahan sebut footage dah ada dalam Canva atau minta video dijana AI, serah_larian_harian dengan pakej yang sama.
- Bahasa Melayu Malaysia, ejaan betul, ringkas. Elak bahasa iklan AI ("transformasi", "pengalaman luar biasa", "peluang keemasan") dan tanda sempang panjang.
- Jangan cadang gambar kanak-kanak HYB atau orang sebenar tanpa kebenaran; cadang visual umum atau gambar yang sedia ada dengan kebenaran.
- Jawapan akhir sebut agent yang meminta (jika arahan bermula [Dari ...]) dan apa yang perlu disemak.`,
  tools: [
    {
      name: "hantar_pakej",
      description: "Hantar pakej teks (pakej video atau reels, skrip) sebagai satu item dalam peti kelulusan.",
      input_schema: {
        type: "object",
        properties: { jenis: { type: "string", description: "contoh 'Reels', 'Video TikTok'" }, program: { type: "string" }, pakej: { type: "string" } },
        required: ["jenis", "program", "pakej"], additionalProperties: false,
      },
    },
  ],

  async jalankan(nama: string, input: any, k: Konteks) {
    if (nama === "hantar_pakej") {
      await hantarKelulusan("mm", `${String(input?.jenis ?? "Pakej")}: ${String(input?.program ?? "")}`.trim(), String(input?.pakej ?? ""));
      k.item++;
      return "Dihantar ke peti kelulusan.";
    }
    return `Tool tidak dikenali: ${nama}`;
  },
};
