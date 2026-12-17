---
name: "jalankan-arahan-ai-office"
description: "Jalankan arahan tertunggak dari Pejabat AI GNG (GNG-Hub) untuk agent CMO, Outreach, HYB, Multimedia dan SuLoh. Guna bila manager kata 'jalankan arahan AI Office' atau semasa larian berjadual."
---

# Jalankan arahan AI Office

Manager memberi arahan kepada agent melalui Pejabat AI (https://gengngajiglobal.github.io/pejabat-ai/) atau bot Telegram @GengNgajiGlobal_Bot. Arahan disimpan dalam jadual `ai_arahan` di projek Supabase **GNG-Hub** (project id `umbfgutbsgqtxoqykjyn`). Skill ini mengambil arahan yang belum dibuat dan menjalankannya, satu per satu, serta menyelesaikan kerja susulan selepas kelulusan.

## Langkah
1. Pastikan GNG-Hub hidup: `select 1;` Kalau timeout, tunggu 30 saat dan cuba sekali lagi. Kalau masih gagal, berhenti dan laporkan bahawa GNG-Hub sedang tidur.
2. Untuk setiap agent yang ada skill, ikut turutan ini:
   - `cmo`, skill `cmo-gng`
   - `orh`, skill `outreach-gng`
   - `hyb`, skill `hyb-gng` (baca dan lapor sahaja; jawapan angka terus dalam `hasil`)
   - `suloh`, skill `suloh-gng` (draf WA follow-up surau, laporan pipeline dan hasil; CRM SuLoh di projek Suloh CRM melalui connector "Suloh Supabase")
   - `mm`, skill `mm-gng` (draf design dalam Canva). Jalankan `mm` paling akhir, selepas `cmo` dan `suloh`, supaya brief yang diserahkan dalam larian yang sama turut dibuat.
3. **Kerja susulan dahulu**, ikut bahagian "Sebelum mula setiap larian" dalam skill agent:
   - item `pinda` dalam 7 hari: baiki ikut `nota_anda` dan hantar semula untuk kelulusan;
   - untuk `orh`: item yang diluluskan tetapi PRM belum dikemas kini (`select * from ai_lulus_belum_prm('orh');`): rekod interaksi dan tarikh follow-up baru dalam Outreach-PRM, kemudian `ai_tanda_prm`.
   - untuk `suloh`: `select * from ai_lulus_belum_prm('suloh');`: rekod interaksi WhatsApp dan gerakkan fasa dalam CRM SuLoh (ikut skill `suloh-gng`), kemudian `ai_tanda_prm`. Biasanya senarai ini kosong kerana Edge Function `agent-api` sudah mengemas kini CRM sebaik item diluluskan (sama untuk `orh`); larian ini hanya membersihkan baki (contoh bila function gagal).
4. **Arahan baru**: `select * from ai_ambil_arahan('<agent>');` Fungsi ini menanda arahan sebagai `sedang` dan memulangkan senarainya. Untuk setiap arahan:
   - Muatkan skill agent itu dan ikut semua peraturannya, termasuk log aktiviti (`ai_log`) dan hantar kelulusan (`ai_hantar_kelulusan`, dengan nombor WhatsApp, teks dan id projek bila ada).
   - Bila selesai: `select ai_siap_arahan('<id>','siap','<hasil 1-3 ayat: apa yang dibuat dan apa yang menunggu kelulusan>');`
   - Kalau tak boleh dibuat (data tiada, arahan kabur, di luar had kuasa): `select ai_siap_arahan('<id>','gagal','<sebab dan apa yang manager perlu jelaskan>');` Jangan meneka arahan yang kabur.
5. Semua agent (cmo, orh, hyb, suloh, mm) kini ada skill.
   - Semua agent juga berjalan setiap masa melalui Edge Function `agent-api` (Claude API, model Haiku): arahan baru diproses sebaik masuk, kemas kini CRM selepas lulus (`suloh`, `orh`), dan pinda draf teks. Arahan yang ia tak boleh buat (perlu Google Sheets, Drive, carian web, Canva, Metricool) dipulangkan sebagai `baru` dengan nota aktiviti "Diserah ke larian harian: ..." dan kadang-kadang bahagian `[Pakej dari agent-api]` dalam teks arahan. Larian ini ambil arahan itu seperti biasa dan guna pakej itu sebagai titik mula.
   - Item `pinda` yang `prm_dikemaskini = true` sudah dibaiki oleh agent-api; abaikan.
6. Agent boleh serahkan kerja kepada agent lain dengan `ai_serah_arahan(dari, kepada, arahan)`; arahan itu bermula `[Dari ...]` dan dikira dalam had 8 arahan.

## Had
- Jangan hantar apa-apa kepada pihak luar. Semua mesej, emel, proposal dan post kekal draf sehingga manager meluluskan; manager sendiri menekan hantar di WhatsApp.
- Satu larian maksimum 8 arahan. Selebihnya biarkan `baru` untuk larian seterusnya.
- Kalau satu arahan gagal, teruskan arahan lain.

## Laporan akhir
Ringkas, dalam Bahasa Melayu Malaysia:
- kerja susulan yang dibuat (pindaan dihantar semula, rekod PRM dikemas kini)
- arahan yang siap (agent, arahan, hasil)
- arahan yang gagal dan sebabnya
- bilangan item baru dalam peti kelulusan, dengan pautan https://gengngajiglobal.github.io/pejabat-ai/
Kalau tiada apa-apa untuk dibuat, tamatkan dengan satu ayat sahaja.