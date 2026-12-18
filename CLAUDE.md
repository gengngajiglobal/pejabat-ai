# Pejabat AI GNG

Pejabat maya untuk agent AI Geng Ngaji Global (GNG). Pengguna ialah manager GNG (Ust Khalaf), bertindak sebagai Chief of Staff: dia semak kerja agent, luluskan atau minta pinda, dan beri arahan. Agent buat kerja; tiada apa dihantar kepada pihak luar tanpa kelulusan manager.

Bahasa: semua teks UI dan komunikasi dalam Bahasa Melayu Malaysia (bukan Indonesia). Istilah teknikal biasa kekal dalam Inggeris.

**Repo ini public.** Jangan commit token, kunci service role, nombor telefon klien, nama PIC atau data PRM.

## Komponen

| Bahagian | Lokasi | Nota |
|---|---|---|
| Page Pejabat AI | `index.html` (repo ini), GitHub Pages: https://gengngajiglobal.github.io/pejabat-ai/ | Satu fail HTML. supabase-js 2.45.4 UMD, login magic link, poll `rpc('ai_keadaan')` setiap 12 saat |
| Ikon app / PWA | `manifest.json`, `ikon-192.png`, `ikon-512.png`, `ikon-maskable-512.png` | Tiga robot atas logo GNG emas |
| Database | Supabase **GNG-Hub**, project id `umbfgutbsgqtxoqykjyn` (ap-southeast-1, free plan, tidur selepas 7 hari tak aktif) | Jadual `ai_*`, fungsi `ai_*` |
| Bot Telegram | Edge Function `telegram-bot` di GNG-Hub (verify_jwt false). Sumber: `supabase/functions/telegram-bot/index.ts` | Bot @GengNgajiGlobal_Bot. Token dalam secret `TELEGRAM_BOT_TOKEN` (diset manual oleh manager, jangan minta token dalam chat) |
| Agent API | Edge Function `agent-api` di GNG-Hub (verify_jwt false). Sumber: `supabase/functions/agent-api/index.ts` | Semua 5 agent berjalan setiap masa melalui Claude API (model Haiku, effort low, prompt caching). Satu fail setiap agent dalam `agen/`; helper dalam `asas.ts`. Dikejutkan trigger DB, bukan jadual. Kerja yang perlu Sheets/Drive/web/Canva/Metricool dipulangkan ke larian harian (dengan `[Pakej dari agent-api]` bila ada). Kunci dalam secret `ANTHROPIC_API_KEY` (diset manual oleh manager; tanpanya semua kerja jatuh ke larian harian). Had 150 panggilan sehari. Kos: `select * from ai_api_kos` |
| Laporan mingguan | `supabase/functions/agent-api/laporan.ts`, jadual `ai_laporan`, pg_cron `ai_laporan_minggu` (Jumaat 4:47 petang MYT, `47 8 * * 5` UTC) | agent-api dengan body `{"jadual":"laporan_minggu"}`. Angka terus dari CRM HYB, SuLoh, Outreach dan GNG-Hub, tanpa model (tiada kos token). Dihantar ke semua chat `ai_telegram`, disimpan dalam `ai_laporan` (medan `data` untuk banding minggu lepas), log `sistem` nota. Hasil bengkel SuLoh (Sheet) tiada |
| CRM Outreach | Supabase **Outreach-PRM**, project id `uvshsmtwklurmkoobdwq` | orgs, contacts, projects, interactions, documents, meetings, tasks. Fungsi agent-api: `ai_orh_followup`, `ai_orh_pipeline`, `ai_orh_cari`, `ai_orh_rekod_lulus` (rahsia vault `ai_office`). Sumber skill `outreach-gng` kini dalam `skills/` |
| Agent | Skill Claude: `cmo-gng`, `outreach-gng`, `hyb-gng`, `mm-gng`, `suloh-gng`, `jalankan-arahan-ai-office` | Larian berjadual "Jalankan arahan AI Office", setiap jam pada minit ke-34, 8:34 pagi hingga 5:34 petang Isnin-Jumaat (`CRON_TZ=Asia/Kuala_Lumpur 34 8-17 * * 1-5`, 10 larian sehari). Prompt larian buat semakan SQL murah dahulu (arahan baru, pinda belum dibaiki, lulus belum rekod CRM); kalau semua 0, tamat tanpa muat skill. Sumber `cmo-gng`, `outreach-gng`, `hyb-gng`, `mm-gng`, `suloh-gng` dan `jalankan-arahan-ai-office` dalam `skills/`; selepas ubah, zip dan upload semula ke claude.ai |
| Pemasaran | Threads @muhd.khalaf sahaja (Metricool brand 7576280) | CMO fokus 3 objektif: SuLoh ke lebih banyak surau/masjid/jabatan, HYB ke lebih banyak jenis tempat, Usolli ke agensi |
| CRM SuLoh | Repo `gengngajiglobal/crm-suloh` (https://gengngajiglobal.github.io/crm-suloh/), Supabase **Suloh CRM** `eficxyqavrmyjqhyqizc` (eu-central-1), connector akaun "Suloh Supabase" | orgs, projects (status, fasa 0-5), contacts, interactions, wa_templates. Agent SuLoh draf WA follow-up; selepas lulus rekod interaksi dan gerakkan fasa (ikut `planNext` dalam `surau.js`). Jadual `suloh_surau`/`suloh_log` di GNG-Hub ialah salinan lama (berhenti 11/12/2026). Hasil bengkel dari Sheet "RINGKASAN MAKLUMAT SULOH" tab `Ringkasan`, dikira dengan `skills/suloh-gng/hasil_suloh.py`. Disahkan sama dengan rekod manager untuk Nov 2026 (17/12/2026) |
| CRM HYB | Repo `gengngajiglobal/hyb-crm`, Supabase projek lain (`upslgwnkqwuswlcnrdot`, tiada dalam connector) | Agent HYB baca Sheet "CRM HYB Salinan (baca sahaja)" (backup setiap malam) dan kira dengan `skills/hyb-gng/kutipan_hyb.py`, formula sama dengan `kira()` dalam `app.js` CRM. Disahkan sama dengan dashboard CRM untuk Nov 2026 (17/12/2026). agent-api baca live melalui fungsi `ai_hyb_data` (migration `20261217000016_ai_office_agent_api.sql` dalam repo hyb-crm, dipasang oleh GitHub Action bila masuk `main`; rahsia disemak dengan hash SHA-256) dan kira dengan `agen/hyb_kira.ts` (port `kutipan_hyb.py`, disahkan sama untuk Okt, Nov, Dis 2026). Migration dalam `main` sejak 17/12/2026; data live Nov 2026 = RM9,170, sama dengan dashboard |

Agent id: `cmo` (CMO), `orh` (Outreach, ketua Khalaf), `hyb` (SSG/HYB, ketua Ridzwan), `suloh` (SuLoh, ketua Ashrif), `mm` (Multimedia, ketua Sarada). Semua agent aktif: `cmo`, `orh`, `hyb` (HYB baca dan lapor sahaja), `mm` (draf Canva, brand kit `kAGrak1rOhM`; Sarada perhalusi), `suloh` (draf WA follow-up surau, laporan pipeline dan hasil; tak tukar status projek). Nilai lain dalam `ai_aktiviti.agent`: `anda`, `sistem`.

## Database GNG-Hub (skema `public`)

Auth sedia ada: `allowed_users`, `profiles`, `departments`, `user_departments`, fungsi `is_manager()`, `has_profile()`, `in_dept()`, trigger `on_auth_user_created`.

Jadual (RLS hidup, tiada policy; semua akses melalui fungsi):
- `ai_aktiviti` (agent, jenis: mula/siap/hantar_kelulusan/rehat/lulus/pinda/nota, tugasan, lokasi, butiran)
- `ai_kelulusan` (agent, tajuk, butiran, pautan, status: menunggu/lulus/pinda, nota_anda, diputus_pada, wa_no, teks_wa, prm_projek, prm_dikemaskini)
- `ai_arahan` (agent, arahan, sumber: pejabat/telegram/chat/agen, status: baru/sedang/siap/gagal/batal, hasil)
- `ai_telegram` (chat_id, email, menunggu_pinda), `ai_tg_kod` (kod sekali guna untuk /daftar)

Fungsi untuk page (security definer, `authenticated`): `ai_keadaan()` (pulangkan saya, semasa, suapan, lulus, sedia, arahan, masa), `ai_putus(id, status, nota)`, `ai_beri_arahan(agent, arahan)`, `ai_batal_arahan(id)`, `ai_peranan_saya()`.

Fungsi untuk agent (hanya melalui connector / postgres, ditarik balik daripada anon dan authenticated): `ai_log(agent, jenis, tugasan, lokasi, butiran)`, `ai_hantar_kelulusan(agent, tajuk, butiran, pautan, wa_no, teks_wa, prm_projek)`, `ai_ambil_arahan(agent)`, `ai_siap_arahan(id, status, hasil)`, `ai_lulus_belum_prm(agent)`, `ai_tanda_prm(id)`, `ai_serah_arahan(dari, kepada, arahan)` (agent serah kerja kepada agent lain; arahan bermula `[Dari ...]`, sumber `agen`).

Fungsi untuk bot (`service_role`): `ai_tg_rahsia`, `ai_tg_pengurus`, `ai_tg_daftar`, `ai_tg_arahan`, `ai_tg_set_pinda`, `ai_tg_putus`, `ai_tg_status`.

Fungsi untuk `agent-api` (`service_role`): `ai_ambil_satu(id)` (ambil satu arahan baru), `ai_pulang_arahan(id, sebab)` (pulangkan ke `baru` untuk larian harian, dengan nota aktiviti), `ai_rahsia_crm(nama)` (vault `suloh_crm_ai`, `orh_prm_ai`, `hyb_crm_ai`; `ai_rahsia_suloh()` lama masih ada). `ai_pulang_arahan(id, sebab, nota)` boleh lampirkan pakej teks pada arahan. Jadual `ai_api_guna` (token setiap panggilan) dan view `ai_api_kos` (kos USD sehari ikut agent).

Trigger `ai_tg_notify` (pg_net, timeout 20000 ms) memanggil `telegram-bot?notify=1` dengan header `x-ai-office-secret` (vault secret `ai_office_dalaman`) bila: kelulusan baru dimasukkan, kelulusan bertukar ke `lulus` (bot hantar butang "Buka WhatsApp"), arahan siap/gagal.

Trigger `ai_agent_api_arahan` (insert `ai_arahan`) dan `ai_agent_api_kelulusan` (status `ai_kelulusan` jadi `lulus`/`pinda`) memanggil `agent-api` untuk agent dalam senarai `ai_agent_api_notify()` (kini kelima-lima). Lulus: `suloh` dan `orh` rekod dalam CRM tanpa AI. Pinda: model tulis semula draf teks (draf dengan pautan Canva dibiar untuk larian harian), tajuk baru "(dipinda)", item lama ditanda `prm_dikemaskini`. Arahan: model dengan tool terhad; arahan daripada agent lain (`sumber = agen`) tidak boleh diserah lagi.

CRM SuLoh: fungsi `ai_suloh_followup`, `ai_suloh_pipeline`, `ai_suloh_cari`, `ai_suloh_rekod_lulus` (anon, disemak dengan `ai_semak_rahsia` terhadap vault `ai_office` di Suloh CRM; nilainya sama dengan vault `suloh_crm_ai` di GNG-Hub). Corak sama untuk Outreach-PRM (vault `ai_office` = `orh_prm_ai`) dan CRM HYB (hash = `hyb_crm_ai`). Jangan commit nilai rahsia ini.

Sejarah migrasi: `supabase_migrations.schema_migrations` (nama bermula `ai_office_`). Baca dari situ; jangan salin ke repo kerana ada data klien.

## Aliran kerja

1. Manager beri arahan (Pejabat AI, atau Telegram `/outreach <arahan>`), lalu `ai_arahan` status `baru`.
2. Larian agent: `ai_ambil_arahan`, buat kerja, `ai_log`, hantar draf dengan `ai_hantar_kelulusan`, kemudian `ai_siap_arahan`.
3. Manager Lulus / Minta pinda (page atau butang Telegram).
4. Selepas Lulus: Telegram hantar butang Buka WhatsApp (`wa.me`), page tunjuk "Sedia dihantar". Manager sendiri tekan hantar.
5. Larian seterusnya: agent Outreach rekod interaksi dalam Outreach-PRM untuk item `ai_lulus_belum_prm('orh')`, follow-up +7 hari, kemudian `ai_tanda_prm`. Item `pinda` dibaiki ikut `nota_anda` dan dihantar semula.

## Page `index.html`

- Pejabat isometrik dilukis dengan canvas 2D. Koordinat dunia 1200x760 (zon, perabot, laluan A*) diunjur dengan `P(x, y, z)`; `K = 0.68`, kanvas 1400x840. Lantai, dinding dan hiasan statik dilukis sekali ke `latar`; objek diisih ikut `x + y` setiap bingkai.
- Watak chibi, tag nama (nama, status, tugasan), papan tugasan, jam dan skrin status live di dinding.
- Tema gelap dengan emas GNG `#F2C14E`. Font: Bricolage Grotesque (tajuk), Plus Jakarta Sans (teks). Warna jabatan: CMO `#A78BFA`, Outreach `#34D399`, SSG/HYB `#38BDF8`, SuLoh `#FB923C`, Multimedia `#F472B6`.
- Desktop: di bawah pejabat ada kad Pasukan dan Aktiviti terkini; panel kanan ada butiran agent (borang arahan) di atas, kemudian tab Kelulusan / Arahan. Hasil arahan dipotong 3 baris, klik untuk baca penuh.
- Animasi: aktiviti baru dimainkan ikut turutan; `mula` ditunjuk sekurang-kurangnya 25 saat (`KERJA_MIN`) walaupun agent-api siap lebih cepat. Suapan `ai_keadaan` ada `lokasi` untuk tujuan ini.
- Acara (Isnin-Jumaat, waktu Malaysia, animasi sahaja): 8:45-9:00 semua ke bilik mesyuarat; 1:00-2:00 petang agent tanpa tugas ke pantri; serah kerja antara agent, kedua-duanya ke bilik mesyuarat selama 3 minit.
- Telefon (<= 900px): tab bawah Pejabat / Kelulusan / Arahan, jalur kad agent, butiran agent sebagai bottom sheet.
- Butang Lulus/Pinda/arahan hanya untuk `peranan === 'manager'`.

## Kerja tertunggak

- Kekal di larian harian: hasil SuLoh (Sheet RINGKASAN), Canva, Metricool, kertas cadangan, peringatan yuran HYB.
- Kalau formula `kira()` HYB berubah, kemas kini `kutipan_hyb.py` dan `agen/hyb_kira.ts` sekali.
- Kalau templat lalai atau `planNext` dalam `surau.js` berubah, kemas kini juga `supabase/functions/agent-api/index.ts` dan fungsi `ai_suloh_rekod_lulus`.
- Jadual larian: setiap jam 8:34 pagi hingga 5:34 petang Isnin-Jumaat (diputuskan 18/12/2026). Jangan ubah tanpa pengesahan manager.
- Kalau susunan tab `Ringkasan` dalam Sheet RINGKASAN MAKLUMAT SULOH berubah, kemas kini `skills/suloh-gng/hasil_suloh.py`.
- Kalau logik fasa dalam CRM SuLoh (`surau.js` `planNext`) berubah, kemas kini SQL dalam `skills/suloh-gng/SKILL.md`.
- Edit video sebenar masih dalam CapCut oleh Sarada; agent `mm` hanya sediakan skrip dan draf kasar dalam Canva.
- Kalau formula kutipan dalam CRM HYB (`kira()` dalam `app.js`) berubah, kemas kini `skills/hyb-gng/kutipan_hyb.py` sekali.

## Cara uji page tanpa login

Gantikan `<script src=".../supabase.min.js">` dengan stub `window.supabase.createClient` yang pulangkan data contoh untuk `rpc('ai_keadaan')`, kemudian buka fail secara tempatan (contoh dengan Playwright).
