// Helper bersama untuk agent-api: akses GNG-Hub, CRM lain, log, kos dan format.
import Anthropic from "npm:@anthropic-ai/sdk@^1.21.0";

export const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
export const MODEL = "claude-haiku-5-5";
export const PEMILIK = "Khalaf";

export type Baris = Record<string, any>;

// ---------- GNG-Hub ----------
export async function db(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const t = await r.text();
  if (!r.ok) throw new Error(t.slice(0, 300));
  return t ? JSON.parse(t) : null;
}
export const rpc = (fn: string, args: Record<string, unknown> = {}) => db(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });

// ---------- CRM lain (publishable key + rahsia dalam vault GNG-Hub) ----------
// Publishable key direka untuk awam (sama seperti config.js setiap CRM); fungsi ai_* semak rahsia.
const CRM = {
  suloh: { url: "https://eficxyqavrmyjqhyqizc.supabase.co", key: "sb_publishable_p6fmZg1fhBy7ILP7NeqM2g_elojeZsD", vault: "suloh_crm_ai" },
  orh: { url: "https://uvshsmtwklurmkoobdwq.supabase.co", key: "sb_publishable_yQcQkkKPhqC1GVGb0RKqQg_WKkFRhSO", vault: "orh_prm_ai" },
  hyb: { url: "https://upslgwnkqwuswlcnrdot.supabase.co", key: "sb_publishable_DBNA1FcAj-xgVk8sblFteg_Svpt9F6e", vault: "hyb_crm_ai" },
} as const;
const rahsia: Record<string, string> = {};

export async function crm(mana: keyof typeof CRM, fn: string, args: Record<string, unknown> = {}) {
  const c = CRM[mana];
  if (!rahsia[mana]) rahsia[mana] = (await rpc("ai_rahsia_crm", { p_nama: c.vault })) ?? "";
  const r = await fetch(`${c.url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: c.key, "Content-Type": "application/json" },
    body: JSON.stringify({ p_rahsia: rahsia[mana], ...args }),
  });
  const t = await r.text();
  if (!r.ok) {
    if (r.status === 404) throw new Error(`fungsi ${fn} belum dipasang di CRM ${mana}`);
    throw new Error(`CRM ${mana}: ${t.slice(0, 200)}`);
  }
  return t ? JSON.parse(t) : null;
}

// ---------- Pejabat AI ----------
export const log = (agent: string, jenis: string, tugasan: string, lokasi = "meja", butiran: string | null = null) =>
  rpc("ai_log", { p_agent: agent, p_jenis: jenis, p_tugasan: tugasan.slice(0, 80), p_lokasi: lokasi, p_butiran: butiran })
    .catch((e) => console.error("ai_log", e));

export function hantarKelulusan(agent: string, tajuk: string, butiran: string | null, o: { pautan?: string | null; wa?: string | null; teks?: string | null; projek?: string | null } = {}) {
  return rpc("ai_hantar_kelulusan", {
    p_agent: agent, p_tajuk: tajuk.slice(0, 200), p_butiran: butiran ? butiran.slice(0, 8000) : null,
    p_pautan: o.pautan ?? null, p_wa_no: o.wa ?? null, p_teks_wa: o.teks ?? null, p_prm_projek: o.projek ?? null,
  });
}

export async function catatGuna(agent: string, jenis: string, rujukan: string, u: Anthropic.Usage) {
  try {
    await db("ai_api_guna", {
      method: "POST",
      body: JSON.stringify({
        agent, jenis, rujukan, model: MODEL,
        input: u.input_tokens ?? 0, output: u.output_tokens ?? 0,
        cache_tulis: u.cache_creation_input_tokens ?? 0, cache_baca: u.cache_read_input_tokens ?? 0,
      }),
      headers: { Prefer: "return=minimal" },
    });
  } catch (e) { console.error("ai_api_guna", e); }
}

export async function gunaHariIni(): Promise<number> {
  const r = await fetch(`${SB_URL}/rest/v1/ai_api_guna?select=id&masa=gte.${hariIni()}T00:00:00%2B08:00`, {
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, Prefer: "count=exact", Range: "0-0" },
  });
  return Number((r.headers.get("content-range") ?? "*/0").split("/")[1]) || 0;
}

// ---------- format ----------
export const hariIni = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
export const BULAN = ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogo", "Sep", "Okt", "Nov", "Dis"];

/** Nombor WhatsApp Malaysia (601xxxxxxxx) daripada teks telefon; kosong jika tiada yang sah. */
export function noWa(phone: unknown): string {
  for (const bah of String(phone ?? "").split(/[\n\r\/,;]+/)) {
    let d = bah.replace(/\D/g, "");
    if (!d) continue;
    if (d[0] === "0") d = "6" + d;
    else if (d[0] === "1" && (d.length === 9 || d.length === 10)) d = "60" + d;
    if (/^601\d{7,9}$/.test(d)) return d;
  }
  return "";
}

/** Sapaan PIC: "Tuan Haji Ali" kekal; nama kosong jadi "tuan/puan". */
export const sapaan = (nama: unknown) => String(nama ?? "").trim() || "tuan/puan";

export const teksDari = (c: Anthropic.ContentBlock[]) =>
  c.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("\n").trim();

export const ralat = (e: unknown) => String((e as Error)?.message ?? e).slice(0, 300);

// ---------- bentuk agent ----------
export interface Konteks {
  arahanId: string;
  agent: string;
  arahan: string;
  dariAgen: boolean; // arahan diserah oleh agent lain (tak boleh serah lagi, elak gelung)
  simpan: Baris; // keadaan tool dalam satu arahan
  diserah: string | null; // sebab serah ke larian harian
  pakej: string | null; // teks yang disediakan untuk larian harian
  gagal: string | null; // soalan kepada manager
  item: number; // bilangan item kelulusan dihantar
}

export interface Agen {
  id: string;
  lokasi: string; // lokasi ai_log semasa kerja
  sistem: string; // arahan sistem (stabil, di-cache)
  tools: Anthropic.Tool[];
  jalankan(nama: string, input: any, k: Konteks): Promise<string>;
  lulus?(kel: Baris): Promise<void>; // kerja tanpa AI selepas manager lulus
  maxTokens?: number;
}

export const ATURAN_AM = `Peraturan am (semua agent GNG):
- Manager ialah Ustaz Khalaf. Tiada apa dihantar kepada pihak luar tanpa kelulusannya; dia sendiri tekan hantar. Semua draf masuk peti kelulusan melalui tool.
- Bahasa Melayu Malaysia yang biasa dan natural, bukan Bahasa Indonesia. Istilah Inggeris biasa kekal (follow-up, target, poster).
- Angka, tarikh, harga dan nama hanya dari tool atau arahan manager. Jangan reka. Kalau tiada, tulis [SEMAK].
- Jangan tulis nombor telefon atau nama penuh orang dalam jawapan akhir.
- Kalau tool data memulangkan ralat atau kerja perlukan sesuatu di luar tool anda (Google Sheets, carian web, Canva, Metricool, Google Drive), panggil serah_larian_harian. Jangan teka.
- Arahan terlalu kabur sampai tak boleh diteka dengan munasabah: minta_penjelasan dengan soalan yang spesifik.
- Jawapan akhir dibaca manager di Pejabat AI dan Telegram: maksimum 4 ayat, angka dahulu, sebut apa yang menunggu kelulusan dan apa yang perlu manager putuskan. Tiada markdown, tiada emoji, tiada tanda sempang panjang.`;
