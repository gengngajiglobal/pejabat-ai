import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import Anthropic from "npm:@anthropic-ai/sdk@^1.21.0";
import { type Agen, ATURAN_AM, type Baris, catatGuna, db, gunaHariIni, hantarKelulusan, hariIni, type Konteks, log, MODEL, ralat, rpc, teksDari } from "./asas.ts";
import { suloh } from "./agen/suloh.ts";
import { orh } from "./agen/orh.ts";
import { hyb } from "./agen/hyb.ts";
import { cmo } from "./agen/cmo.ts";
import { mm } from "./agen/mm.ts";
import { laporanMinggu } from "./laporan.ts";

// Agent Pejabat AI melalui Claude API (model Haiku). Dikejutkan oleh trigger DB `ai_agent_api_notify`:
// - arahan baru: model pilih tool agent itu; kerja yang perlu Sheets/web/Canva/Metricool dipulangkan ke larian harian
// - kelulusan `lulus`: kerja tanpa AI (contoh rekod log dan follow-up dalam CRM)
// - kelulusan `pinda`: model tulis semula draf teks ikut nota manager
// Angka dan templat dikira dengan kod; model hanya memilih dan menulis ayat.
// Tanpa ANTHROPIC_API_KEY, semua arahan dibiarkan `baru` untuk larian harian claude.ai.

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const AGEN: Record<string, Agen> = { suloh, orh, hyb, cmo, mm };
const HAD_HARIAN = 150; // panggilan API sehari (semua agent); lebih dari ini, kerja diserah ke larian harian
const HAD_PUSINGAN = 8;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Tool bersama, dilampirkan selepas tool setiap agent (susunan tetap supaya cache kekal)
const TOOL_AM: Anthropic.Tool[] = [
  {
    name: "serah_agent",
    description: "Serah sebahagian kerja kepada agent lain melalui Pejabat AI: mm (poster, video, design), cmo (content Threads, strategi pemasaran), orh (lead organisasi, agensi, proposal), suloh (surau/masjid untuk SuLoh), hyb (tempat kelas HYB). Brief mesti lengkap: apa, untuk siapa, fakta wajib, tarikh perlu.",
    input_schema: {
      type: "object",
      properties: { kepada: { type: "string", enum: ["mm", "cmo", "orh", "suloh", "hyb"] }, brief: { type: "string" } },
      required: ["kepada", "brief"], additionalProperties: false,
    },
  },
  {
    name: "serah_larian_harian",
    description: "Pulangkan arahan ini kepada larian harian claude.ai (8:34 pagi hari bekerja), yang ada Google Sheets, Drive, carian web, Canva dan Metricool. pakej (pilihan): teks yang anda dah sediakan untuk disambung oleh larian harian, contoh teks poster.",
    input_schema: { type: "object", properties: { sebab: { type: "string" }, pakej: { type: "string" } }, required: ["sebab"], additionalProperties: false },
  },
  {
    name: "minta_penjelasan",
    description: "Tutup arahan sebagai gagal kerana terlalu kabur, dengan soalan spesifik kepada manager.",
    input_schema: { type: "object", properties: { soalan: { type: "string" } }, required: ["soalan"], additionalProperties: false },
  },
];

async function toolAm(nama: string, input: any, k: Konteks): Promise<string> {
  if (nama === "serah_agent") {
    if (k.dariAgen) return "Tidak dibenarkan: arahan ini sendiri diserah oleh agent lain. Sebut cadangan dalam jawapan akhir.";
    if (input?.kepada === k.agent) return "Tidak boleh serah kepada diri sendiri.";
    await rpc("ai_serah_arahan", { p_dari: k.agent, p_kepada: String(input?.kepada), p_arahan: String(input?.brief ?? "").slice(0, 2000) });
    k.simpan.serahan = [...(k.simpan.serahan ?? []), input?.kepada];
    return `Diserah kepada ${input?.kepada}.`;
  }
  if (nama === "serah_larian_harian") {
    k.diserah = String(input?.sebab ?? "perlu larian harian").slice(0, 150);
    k.pakej = input?.pakej ? String(input.pakej) : null;
    return "Diserah. Tamatkan sekarang tanpa jawapan lanjut.";
  }
  if (nama === "minta_penjelasan") {
    k.gagal = String(input?.soalan ?? "Arahan kurang jelas.").slice(0, 600);
    return "Dicatat. Tamatkan sekarang tanpa jawapan lanjut.";
  }
  return `Tool tidak dikenali: ${nama}`;
}

const client = () => new Anthropic(); // baca ANTHROPIC_API_KEY
const sistemPenuh = (a: Agen) => `${a.sistem}\n\n${ATURAN_AM}`;

async function urusArahan(id: string) {
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return; // larian harian akan ambil
  const [a] = (await rpc("ai_ambil_satu", { p_id: id })) ?? [];
  if (!a) return; // sudah diambil pemproses lain
  const ag = AGEN[a.agent];
  if (!ag) { await rpc("ai_pulang_arahan", { p_id: id, p_sebab: "agent belum ada di agent-api" }); return; }
  if ((await gunaHariIni()) >= HAD_HARIAN) {
    await rpc("ai_pulang_arahan", { p_id: id, p_sebab: `had harian API (${HAD_HARIAN}) dicapai` });
    return;
  }
  await log(ag.id, "mula", a.arahan, ag.lokasi);
  const k: Konteks = {
    arahanId: id, agent: ag.id, arahan: a.arahan, dariAgen: a.sumber === "agen",
    simpan: {}, diserah: null, pakej: null, gagal: null, item: 0,
  };
  const tools = [...ag.tools, ...TOOL_AM];
  const messages: Anthropic.MessageParam[] = [{
    role: "user",
    content: `Tarikh hari ini: ${hariIni()} (waktu Malaysia).\n${k.dariAgen ? "Arahan daripada agent lain" : "Arahan manager"}: ${a.arahan}`,
  }];
  try {
    let jawapan = "";
    for (let i = 0; i < HAD_PUSINGAN; i++) {
      const res = await client().messages.create({
        model: MODEL,
        max_tokens: ag.maxTokens ?? 4000,
        system: [{ type: "text", text: sistemPenuh(ag), cache_control: { type: "ephemeral" } }],
        tools,
        output_config: { effort: "low" },
        messages,
      });
      await catatGuna(ag.id, "arahan", id, res.usage);
      if (res.stop_reason === "refusal") throw new Error("Permintaan ditolak oleh model");
      messages.push({ role: "assistant", content: res.content });
      const panggilan = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
      if (res.stop_reason !== "tool_use" || panggilan.length === 0) {
        if (res.stop_reason === "max_tokens") throw new Error("jawapan terpotong (max_tokens)");
        jawapan = teksDari(res.content);
        break;
      }
      const keputusan: Anthropic.ToolResultBlockParam[] = [];
      for (const t of panggilan) {
        try {
          const isi = TOOL_AM.some((x) => x.name === t.name) ? await toolAm(t.name, t.input, k) : await ag.jalankan(t.name, t.input, k);
          keputusan.push({ type: "tool_result", tool_use_id: t.id, content: isi });
        } catch (e) {
          keputusan.push({ type: "tool_result", tool_use_id: t.id, content: `Ralat: ${ralat(e)}`, is_error: true });
        }
      }
      messages.push({ role: "user", content: keputusan });
      if (k.diserah || k.gagal) break;
    }
    if (k.diserah) {
      await rpc("ai_pulang_arahan", { p_id: id, p_sebab: k.diserah, p_nota: k.pakej });
      return;
    }
    if (k.gagal) {
      await rpc("ai_siap_arahan", { p_id: id, p_status: "gagal", p_hasil: `Perlu penjelasan: ${k.gagal}` });  // ai_siap_arahan sendiri dah rekod aktiviti
      return;
    }
    if (!jawapan) jawapan = k.item ? `${k.item} item dihantar untuk kelulusan.` : "Arahan diproses tetapi tiada jawapan; semak semula arahan.";
    await rpc("ai_siap_arahan", { p_id: id, p_status: "siap", p_hasil: jawapan.slice(0, 1200) });  // ai_siap_arahan sendiri dah rekod aktiviti
  } catch (e) {
    console.error("arahan", e);
    // Biar larian harian cuba semula
    await rpc("ai_pulang_arahan", { p_id: id, p_sebab: `ralat API: ${ralat(e).slice(0, 150)}` }).catch(() => {});
  }
}

async function urusKelulusan(id: string) {
  const [kel] = (await db(`ai_kelulusan?id=eq.${id}&select=id,agent,tajuk,butiran,pautan,status,nota_anda,wa_no,teks_wa,prm_projek,prm_dikemaskini,diputus_pada`)) ?? [];
  const ag = kel && AGEN[kel.agent];
  if (!ag || kel.prm_dikemaskini) return;

  if (kel.status === "lulus") {
    if (ag.lulus) await ag.lulus(kel);
    return;
  }
  if (kel.status === "pinda") await pinda(ag, kel);
}

// Pinda teks dengan model. Draf dengan pautan (Canva, Docs) dibiar untuk larian harian.
async function pinda(ag: Agen, kel: Baris) {
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return;
  const wa = !!kel.teks_wa;
  if (!wa && (kel.pautan || !kel.butiran)) return;
  if ((await gunaHariIni()) >= HAD_HARIAN) return;
  await log(ag.id, "mula", `Pinda: ${kel.tajuk}`, ag.lokasi);
  const asal = wa ? kel.teks_wa : kel.butiran;
  const res = await client().messages.create({
    model: MODEL,
    max_tokens: wa ? 2000 : 6000,
    system: [{ type: "text", text: sistemPenuh(ag), cache_control: { type: "ephemeral" } }],
    output_config: { effort: "low" },
    messages: [{
      role: "user",
      content: `Tulis semula ${wa ? "mesej WhatsApp" : "draf"} ini ikut nota manager. Kekalkan fakta, nama dan pautan yang ada melainkan nota minta ubah. Pulangkan teks baharu sahaja, tanpa penerangan.\n\nDraf asal:\n${asal}\n\nNota manager:\n${kel.nota_anda ?? ""}`,
    }],
  });
  await catatGuna(ag.id, "pinda", kel.id, res.usage);
  const teks = teksDari(res.content);
  if (res.stop_reason !== "end_turn" || !teks) return; // larian harian akan baiki
  const tajuk = /\(dipinda\)$/.test(kel.tajuk) ? kel.tajuk : `${kel.tajuk} (dipinda)`;
  if (wa) {
    await hantarKelulusan(ag.id, tajuk, `Dipinda ikut nota: ${kel.nota_anda ?? ""}`, { wa: kel.wa_no, teks, projek: kel.prm_projek });
  } else {
    await hantarKelulusan(ag.id, tajuk, teks, { projek: kel.prm_projek });
  }
  await rpc("ai_tanda_prm", { p_id: kel.id }); // tanda: pinda ini sudah dibaiki
  await log(ag.id, "siap", `Pinda: ${kel.tajuk}`, ag.lokasi);
}

Deno.serve(async (req: Request) => {
  let rahsia = "";
  try { rahsia = (await rpc("ai_tg_rahsia")) ?? ""; } catch { return new Response("db", { status: 503 }); }
  if (!rahsia || req.headers.get("x-ai-office-secret") !== rahsia) return new Response("forbidden", { status: 403 });
  let body: any = null;
  try { body = await req.json(); } catch { return new Response("bad request", { status: 400 }); }
  if (body?.jadual === "laporan_minggu") {
    EdgeRuntime.waitUntil(laporanMinggu().catch((e) => console.error("laporan", e)));
    return new Response("ok");
  }
  const id = String(body?.id ?? "");
  if (!UUID.test(id)) return new Response("bad request", { status: 400 });

  const kerja = body.jadual === "ai_arahan" ? urusArahan(id) : body.jadual === "ai_kelulusan" ? urusKelulusan(id) : Promise.resolve();
  // Jawab segera; kerja diteruskan di latar (pg_net ada had masa 20 saat)
  EdgeRuntime.waitUntil(kerja.catch((e) => console.error("agent-api", e)));
  return new Response("ok");
});
