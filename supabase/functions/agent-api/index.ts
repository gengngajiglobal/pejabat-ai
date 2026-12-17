import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import Anthropic from "npm:@anthropic-ai/sdk@^1.21.0";

// Agent Pejabat AI melalui Claude API (Haiku). Dikejutkan oleh trigger DB `ai_agent_api_notify`:
// - arahan baru untuk agent suloh: Haiku pilih tool (senarai follow-up, hantar draf, pipeline, cari surau)
// - kelulusan `lulus`: rekod log dan gerakkan fasa dalam CRM SuLoh (tanpa AI, tiada token)
// - kelulusan `pinda`: Haiku tulis semula draf ikut nota manager
// Angka dan templat dikira dengan kod; AI hanya memilih dan menulis ayat. Tanpa ANTHROPIC_API_KEY,
// arahan dibiarkan `baru` untuk larian harian claude.ai.

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SULOH_URL = "https://eficxyqavrmyjqhyqizc.supabase.co";
const SULOH_ANON = "sb_publishable_p6fmZg1fhBy7ILP7NeqM2g_elojeZsD"; // publishable key, sama seperti config.js CRM SuLoh
const MODEL = "claude-haiku-5-5";
const HAD_HARIAN = 80; // panggilan API sehari; lebih dari ini, arahan diserah ke larian harian
const HAD_PUSINGAN = 8;
const PEMILIK = "Khalaf";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------- helper ----------
async function db(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const t = await r.text();
  if (!r.ok) throw new Error(t);
  return t ? JSON.parse(t) : null;
}
const rpc = (fn: string, args: Record<string, unknown> = {}) => db(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });

let rahsiaSuloh = "";
async function suloh(fn: string, args: Record<string, unknown> = {}) {
  if (!rahsiaSuloh) rahsiaSuloh = (await rpc("ai_rahsia_suloh")) ?? "";
  const r = await fetch(`${SULOH_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: SULOH_ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ p_rahsia: rahsiaSuloh, ...args }),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`CRM SuLoh: ${t}`);
  return t ? JSON.parse(t) : null;
}

const log = (jenis: string, tugasan: string, butiran: string | null = null) =>
  rpc("ai_log", { p_agent: "suloh", p_jenis: jenis, p_tugasan: tugasan.slice(0, 80), p_lokasi: "crm", p_butiran: butiran }).catch((e) => console.error("ai_log", e));

async function catatGuna(jenis: string, rujukan: string, u: Anthropic.Usage) {
  try {
    await db("ai_api_guna", {
      method: "POST",
      body: JSON.stringify({
        agent: "suloh", jenis, rujukan, model: MODEL,
        input: u.input_tokens ?? 0, output: u.output_tokens ?? 0,
        cache_tulis: u.cache_creation_input_tokens ?? 0, cache_baca: u.cache_read_input_tokens ?? 0,
      }),
      headers: { Prefer: "return=minimal" },
    });
  } catch (e) { console.error("ai_api_guna", e); }
}

async function guna_hari_ini(): Promise<number> {
  const hari = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  const r = await fetch(`${SB_URL}/rest/v1/ai_api_guna?select=id&masa=gte.${hari}T00:00:00%2B08:00`, {
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, Prefer: "count=exact", Range: "0-0" },
  });
  return Number((r.headers.get("content-range") ?? "*/0").split("/")[1]) || 0;
}

// ---------- templat WhatsApp (sama dengan surau.js CRM SuLoh) ----------
const TEMPLAT_LALAI = [
  "Assalamualaikum {PIC}.\n\nSaya {Pemilik} dari program SuLOh (Surah Lazim Ohsem). Kami ingin menawarkan bengkel santai untuk jemaah {Nama} memperbaiki bacaan surah-surah lazim yang dibaca dalam solat.\n\nKertas kerja ringkas: {LinkKK}\n\nBoleh saya tahu siapa wakil AJK yang sesuai untuk saya berbincang? Terima kasih.",
  "Assalamualaikum {PIC}, semoga sihat.\n\nSekadar susulan mesej saya beberapa hari lepas tentang program SuLOh di {Nama}. Ini kertas kerja ringkas untuk dibincangkan bersama AJK: {LinkKK}\n\nJika ada soalan tentang format atau aturcara, saya sedia membantu.",
  "Assalamualaikum {PIC}.\n\nAlhamdulillah, SuLOh telah diadakan di beberapa tempat, antaranya Masjid Damansara Perdana, Masjid Al-Falah Taman Tun Teja, Masjid Tengku Ampuan Jamaah, Masjid Jamek Jamaiyah, Masjid Pintal Tali, Masjid Ar Raudhah Taman Rasa Sayang, Masjid Raja Bendahara Tengku Badar Shah dan Pondok Unais. Jemaah di sana telah berkongsi testimoni mereka selepas program.\nVideo testimoni: {LinkVideo}\n\nBacaan surah lazim yang betul memberi kesan terus kepada solat harian jemaah. Apakah slot yang biasanya sesuai di {Nama}? Selepas Maghrib atau hujung minggu?",
  "Assalamualaikum {PIC}.\n\nAlhamdulillah, setakat ini {JumlahConfirm} surau dan masjid telah bersetuju menganjurkan SuLOh bersama kami.\nPoster program: {LinkPoster}\n\nJika AJK {Nama} berminat, saya boleh cadangkan beberapa tarikh untuk dipilih.",
  "Assalamualaikum {PIC}.\n\nKami faham jadual surau sentiasa padat. Jika masa belum sesuai sekarang, tidak mengapa. Boleh saya hubungi semula dalam beberapa bulan lagi?\n\nSemoga Allah permudahkan urusan {Nama}. Terima kasih atas masa {PIC}.",
];
const TAG_PAUTAN = ["LinkKK", "LinkVideo", "LinkPoster"];

function isiTemplat(templat: string, ctx: Record<string, string>): string {
  const nilai = (t: string) => (ctx[t] ?? "").trim();
  const baris = templat.split("\n").filter((l) => !TAG_PAUTAN.some((t) => l.includes(`{${t}}`) && !nilai(t)));
  return baris.join("\n").replace(/\{(\w+)\}/g, (m, t) => (t in ctx ? nilai(t) : m))
    .replace(/[ \t]{2,}/g, " ").replace(/ +\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function noWa(phone: unknown): string {
  for (const bah of String(phone ?? "").split(/[\n\r\/,;]+/)) {
    let d = bah.replace(/\D/g, "");
    if (!d) continue;
    if (d[0] === "0") d = "6" + d;
    else if (d[0] === "1" && (d.length === 9 || d.length === 10)) d = "60" + d;
    if (/^601\d{7,9}$/.test(d)) return d;
  }
  return "";
}

// ---------- tool untuk Haiku ----------
type Baris = Record<string, any>;
interface Konteks { arahanId: string; senarai: Map<string, Baris>; data: Baris | null; diserah: string | null; draf: number }

const TOOLS: Anthropic.Tool[] = [
  {
    name: "senarai_followup",
    description: "Senarai surau yang follow-up dah lewat atau hari ini, ikut keutamaan (Tunggu lulus, Berminat, kemudian Kenalan baru paling lama lewat). Surau yang sudah ada draf menunggu kelulusan tidak disenaraikan. Pulangkan jumlah lewat keseluruhan dan senarai ringkas tanpa nama atau nombor PIC.",
    input_schema: { type: "object", properties: { had: { type: "integer", description: "Bilangan surau, 1-25. Lalai 10." } }, required: [], additionalProperties: false },
  },
  {
    name: "hantar_draf",
    description: "Sediakan draf WhatsApp follow-up ikut templat fasa CRM untuk surau dari senarai_followup, dan hantar setiap satu ke peti kelulusan manager. Panggil senarai_followup dahulu. ayat_tambahan pilihan: satu ayat ringkas yang sesuai dengan log terakhir (contoh merujuk permintaan surat), tanpa fakta, harga atau tarikh yang direka.",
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
  {
    name: "serah_larian_harian",
    description: "Serah arahan ini kepada larian harian (claude.ai) bila ia perlukan Google Sheets (hasil bengkel, jualan buku, tajaan), carian web (sasaran surau/masjid/jabatan baru), Canva atau Threads, atau apa-apa di luar tool lain.",
    input_schema: { type: "object", properties: { sebab: { type: "string" } }, required: ["sebab"], additionalProperties: false },
  },
];

async function jalankanTool(nama: string, input: any, k: Konteks): Promise<string> {
  if (nama === "senarai_followup") {
    const menunggu = await db("ai_kelulusan?agent=eq.suloh&status=eq.menunggu&prm_projek=not.is.null&select=prm_projek");
    const kecuali = (menunggu ?? []).map((x: any) => x.prm_projek);
    const had = Math.max(1, Math.min(25, Number(input?.had) || 10));
    const data = await suloh("ai_suloh_followup", { p_had: had, p_kecuali: kecuali });
    k.data = data;
    for (const b of data.senarai ?? []) k.senarai.set(b.projek, b);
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
    const hasil: string[] = [];
    let dihantar = 0;
    for (const d of (input?.draf ?? []).slice(0, 25)) {
      const b = k.senarai.get(String(d?.projek));
      if (!b) { hasil.push(`${d?.projek}: tiada dalam senarai_followup`); continue; }
      const wa = noWa(b.telefon);
      if (!wa) { hasil.push(`${b.surau}: tiada nombor telefon sah, dilangkau`); continue; }
      const fasa = Math.max(0, Math.min(4, Number(b.fasa) || 0));
      const templat = k.data?.templat?.[String(fasa)] || TEMPLAT_LALAI[fasa];
      const p = k.data?.pautan ?? {};
      let teks = isiTemplat(templat, {
        PIC: b.pic || "tuan/puan", Pemilik: PEMILIK, Nama: b.surau ?? "", Kawasan: b.kawasan ?? "",
        JumlahConfirm: String(k.data?.jumlah_confirm ?? ""), LinkKK: p.link_kk ?? "", LinkVideo: p.link_video ?? "", LinkPoster: p.link_poster ?? "",
      });
      const tambah = String(d?.ayat_tambahan ?? "").trim().slice(0, 300);
      if (tambah) {
        const i = teks.indexOf("\n\n");
        teks = i > 0 ? `${teks.slice(0, i)}\n\n${tambah}${teks.slice(i)}` : `${teks}\n\n${tambah}`;
      }
      const butiran = `Status ${b.status}, lewat ${b.hari_lewat} hari, PIC dalaman ${b.pic_dalaman ?? "-"}.` + (b.log_terakhir ? ` Log terakhir: ${b.log_terakhir}` : "");
      await rpc("ai_hantar_kelulusan", {
        p_agent: "suloh", p_tajuk: `WA fasa ${fasa}: ${b.surau}`, p_butiran: butiran, p_pautan: null,
        p_wa_no: wa, p_teks_wa: teks, p_prm_projek: b.projek,
      });
      k.senarai.delete(b.projek);
      dihantar++;
    }
    k.draf += dihantar;
    return JSON.stringify({ dihantar, nota: hasil });
  }
  if (nama === "laporan_pipeline") return JSON.stringify(await suloh("ai_suloh_pipeline"));
  if (nama === "cari_surau") return JSON.stringify(await suloh("ai_suloh_cari", { p_kata: String(input?.kata ?? "") }));
  if (nama === "serah_larian_harian") { k.diserah = String(input?.sebab ?? "perlu larian harian"); return "Diserah. Tamatkan sekarang tanpa jawapan lanjut."; }
  return `Tool tidak dikenali: ${nama}`;
}

const SISTEM = `Anda agent SuLoh (AI) Geng Ngaji Global, berjalan melalui API dengan tool yang terhad. SuLoh ialah bengkel memperbaiki bacaan surah lazim untuk jemaah surau dan masjid. Manager (Ustaz Khalaf) memberi arahan; setiap mesej kepada surau mesti melalui kelulusannya, dan dia sendiri yang menekan hantar di WhatsApp.

Cara bekerja:
- Arahan follow-up ("follow-up surau", "draf WA", "surau lewat"): panggil senarai_followup, kemudian hantar_draf untuk surau yang sesuai. Maksimum 10 draf melainkan arahan sebut bilangan lain. Jangan draf untuk surau yang log terakhirnya menunjukkan mereka menolak, minta bayaran, atau perlu keputusan manager; sebut surau itu dalam jawapan. Surau tanpa telefon sah akan dilangkau oleh tool.
- ayat_tambahan hanya bila log terakhir memberi sebab yang jelas (contoh AJK minta surat, minta tarikh). Satu ayat, bahasa sopan, tiada fakta atau tarikh yang direka.
- Laporan atau soalan pipeline: laporan_pipeline. Soalan tentang surau tertentu: cari_surau.
- Hasil bengkel, jualan buku, tajaan, sasaran surau/masjid/jabatan baru, poster atau content: serah_larian_harian.
- Arahan kabur: buat follow-up dengan had 10 dan sebut andaian itu.

Jawapan akhir (dibaca manager di Pejabat AI dan Telegram): Bahasa Melayu Malaysia yang biasa, maksimum 4 ayat, angka dahulu. Sebut berapa draf menunggu kelulusan, baki lewat, dan apa yang perlu manager putuskan. Jangan tulis nombor telefon atau nama PIC. Tiada markdown, tiada emoji.`;

const client = () => new Anthropic(); // baca ANTHROPIC_API_KEY

async function urusArahan(id: string) {
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return; // larian harian akan ambil
  const [a] = (await rpc("ai_ambil_satu", { p_id: id })) ?? [];
  if (!a) return; // sudah diambil pemproses lain
  if ((await guna_hari_ini()) >= HAD_HARIAN) {
    await rpc("ai_pulang_arahan", { p_id: id, p_sebab: `had harian API (${HAD_HARIAN}) dicapai` });
    return;
  }
  await log("mula", a.arahan);
  const k: Konteks = { arahanId: id, senarai: new Map(), data: null, diserah: null, draf: 0 };
  const tarikh = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: `Tarikh hari ini: ${tarikh}.\nArahan manager: ${a.arahan}` }];
  try {
    let jawapan = "";
    for (let i = 0; i < HAD_PUSINGAN; i++) {
      const res = await client().messages.create({
        model: MODEL,
        max_tokens: 4000,
        system: [{ type: "text", text: SISTEM, cache_control: { type: "ephemeral" } }],
        tools: TOOLS,
        output_config: { effort: "low" },
        messages,
      });
      await catatGuna("arahan", id, res.usage);
      if (res.stop_reason === "refusal") throw new Error("Permintaan ditolak oleh model");
      messages.push({ role: "assistant", content: res.content });
      const panggilan = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
      if (res.stop_reason !== "tool_use" || panggilan.length === 0) {
        jawapan = res.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("\n").trim();
        break;
      }
      const keputusan: Anthropic.ToolResultBlockParam[] = [];
      for (const t of panggilan) {
        try {
          keputusan.push({ type: "tool_result", tool_use_id: t.id, content: await jalankanTool(t.name, t.input, k) });
        } catch (e) {
          keputusan.push({ type: "tool_result", tool_use_id: t.id, content: `Ralat: ${String((e as Error)?.message ?? e).slice(0, 300)}`, is_error: true });
        }
      }
      messages.push({ role: "user", content: keputusan });
      if (k.diserah) break;
    }
    if (k.diserah) {
      await rpc("ai_pulang_arahan", { p_id: id, p_sebab: k.diserah });
      return;
    }
    if (!jawapan) jawapan = k.draf ? `${k.draf} draf WA follow-up dihantar untuk kelulusan.` : "Arahan diproses tetapi tiada jawapan; semak semula arahan.";
    await rpc("ai_siap_arahan", { p_id: id, p_status: "siap", p_hasil: jawapan.slice(0, 800) });
    await log("siap", a.arahan);
  } catch (e) {
    console.error("arahan", e);
    // Biar larian harian cuba semula
    await rpc("ai_pulang_arahan", { p_id: id, p_sebab: `ralat API: ${String((e as Error)?.message ?? e).slice(0, 150)}` }).catch(() => {});
  }
}

async function urusKelulusan(id: string) {
  const [k] = (await db(`ai_kelulusan?id=eq.${id}&select=id,agent,tajuk,butiran,status,nota_anda,wa_no,teks_wa,prm_projek,prm_dikemaskini,diputus_pada`)) ?? [];
  if (!k || k.agent !== "suloh" || !k.prm_projek || k.prm_dikemaskini) return;

  if (k.status === "lulus") {
    // Tiada AI: rekod log WhatsApp dan gerakkan fasa
    const fasa = /WA fasa (\d)/.exec(k.tajuk ?? "")?.[1];
    const r = await suloh("ai_suloh_rekod_lulus", {
      p_projek: k.prm_projek, p_masa: k.diputus_pada,
      p_ringkasan: `WA${fasa ? " fasa " + fasa : ""} dihantar (draf agent AI, diluluskan manager)`,
    });
    await rpc("ai_tanda_prm", { p_id: id });
    await log("nota", `CRM dikemas kini: ${k.tajuk}`, r?.next_followup ? `fasa ${r.fasa}, follow-up ${r.next_followup}` : r?.nota ?? null);
    return;
  }

  if (k.status === "pinda" && k.teks_wa && Deno.env.get("ANTHROPIC_API_KEY")) {
    if ((await guna_hari_ini()) >= HAD_HARIAN) return; // larian harian akan baiki
    await log("mula", `Pinda: ${k.tajuk}`);
    const res = await client().messages.create({
      model: MODEL,
      max_tokens: 3000,
      system: [{ type: "text", text: SISTEM, cache_control: { type: "ephemeral" } }],
      output_config: { effort: "low" },
      messages: [{
        role: "user",
        content: `Tulis semula mesej WhatsApp ini ikut nota manager. Kekalkan sapaan, nama surau dan pautan yang ada. Pulangkan teks mesej sahaja, tanpa penerangan.\n\nMesej asal:\n${k.teks_wa}\n\nNota manager:\n${k.nota_anda ?? ""}`,
      }],
    });
    await catatGuna("pinda", id, res.usage);
    const teks = res.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("\n").trim();
    if (res.stop_reason !== "end_turn" || !teks) return; // larian harian akan baiki
    await rpc("ai_hantar_kelulusan", {
      p_agent: "suloh", p_tajuk: k.tajuk, p_butiran: `Dipinda ikut nota: ${k.nota_anda ?? ""}`.slice(0, 500), p_pautan: null,
      p_wa_no: k.wa_no, p_teks_wa: teks, p_prm_projek: k.prm_projek,
    });
    await rpc("ai_tanda_prm", { p_id: id }); // tanda pinda ini sudah dibaiki
    await log("siap", `Pinda: ${k.tajuk}`);
  }
}

Deno.serve(async (req: Request) => {
  let rahsia = "";
  try { rahsia = (await rpc("ai_tg_rahsia")) ?? ""; } catch { return new Response("db", { status: 503 }); }
  if (!rahsia || req.headers.get("x-ai-office-secret") !== rahsia) return new Response("forbidden", { status: 403 });
  let body: any = null;
  try { body = await req.json(); } catch { return new Response("bad request", { status: 400 }); }
  const id = String(body?.id ?? "");
  if (!UUID.test(id)) return new Response("bad request", { status: 400 });

  const kerja = body.jadual === "ai_arahan" ? urusArahan(id) : body.jadual === "ai_kelulusan" ? urusKelulusan(id) : Promise.resolve();
  // Jawab segera; kerja diteruskan di latar (pg_net ada had masa 20 saat)
  EdgeRuntime.waitUntil(kerja.catch((e) => console.error("agent-api", e)));
  return new Response("ok");
});
