import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// Bot Telegram AI Office GNG
// - webhook Telegram: arahan kepada agent, status, butang Lulus / Minta pinda
// - ?notify=1 : dipanggil oleh trigger DB untuk hantar notifikasi
// - ?pasang=1 : daftar webhook dan senarai arahan bot

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const PEJABAT = "https://gengngajiglobal.github.io/pejabat-ai/";
const AGEN: Record<string, string> = { cmo: "cmo", outreach: "orh", orh: "orh", suloh: "suloh", hyb: "hyb", ssg: "hyb", multimedia: "mm", mm: "mm" };
const NAMA: Record<string, string> = { cmo: "CMO", orh: "Outreach", suloh: "SuLoh", hyb: "SSG / HYB", mm: "Multimedia" };
const AKTIF = ["cmo", "orh", "hyb", "suloh", "mm"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let rahsiaCache: string | null = null;

function token(): string {
  return (Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "").trim();
}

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
async function rahsia(): Promise<string> {
  if (!rahsiaCache) rahsiaCache = await rpc("ai_tg_rahsia");
  return rahsiaCache ?? "";
}
async function tg(method: string, body: unknown) {
  const t = token();
  if (!t) throw new Error("TELEGRAM_BOT_TOKEN belum diset");
  const r = await fetch(`https://api.telegram.org/bot${t}/${method}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  return await r.json();
}
const hantar = (chat: number, text: string, extra: Record<string, unknown> = {}) =>
  tg("sendMessage", { chat_id: chat, text: text.slice(0, 4000), disable_web_page_preview: true, ...extra });
function ralatMesej(e: unknown): string {
  const m = String((e as Error)?.message ?? e);
  try { return JSON.parse(m).message ?? m; } catch { return m; }
}

const BANTUAN = `Arahan yang boleh digunakan:
/outreach <arahan> - arahan kepada agent Outreach
/cmo <arahan> - arahan kepada agent CMO
/hyb <arahan> - soalan kutipan, yuran dan pelajar HYB
/multimedia <arahan> - poster, story, reels dan bahan cetak (draf Canva)
/suloh <arahan> - follow-up surau, pipeline dan hasil SuLoh
/status - kelulusan dan arahan tertunggak
/bantuan - senarai ini

Contoh: /outreach semak follow-up yang dah lewat

Arahan dijalankan pada larian agent seterusnya.
Pejabat AI: ${PEJABAT}`;

function butangLulus(id: string) {
  return { reply_markup: { inline_keyboard: [[{ text: "Lulus", callback_data: `l:${id}` }, { text: "Minta pinda", callback_data: `p:${id}` }]] } };
}

async function mesej(m: any) {
  const chat: number = m.chat.id;
  const teks: string = String(m.text ?? "").trim();
  const cmdRaw = teks.split(/\s+/)[0] ?? "";
  const cmd = cmdRaw.toLowerCase().replace(/@.*$/, "");
  const isi = teks.slice(cmdRaw.length).trim();

  if (cmd === "/start") return hantar(chat, "Assalamualaikum. Ini bot AI Office GNG.\nUntuk sambung akaun anda, hantar: /daftar KOD\n\n" + BANTUAN);
  if (cmd === "/daftar") {
    const nama = [m.from?.first_name, m.from?.last_name].filter(Boolean).join(" ");
    const r = await rpc("ai_tg_daftar", { p_chat: chat, p_kod: isi, p_nama: nama });
    return hantar(chat, r === "ok" ? "Berjaya disambung. Notifikasi kelulusan dan arahan siap akan masuk di sini.\n\n" + BANTUAN : String(r));
  }

  const emel = await rpc("ai_tg_pengurus", { p_chat: chat });
  if (!emel) return hantar(chat, "Chat ini belum didaftarkan. Hantar /daftar KOD dahulu.");

  if (cmd === "/bantuan" || cmd === "/help") return hantar(chat, BANTUAN);

  if (cmd === "/status") {
    const st = await rpc("ai_tg_status", { p_chat: chat });
    const lulus = st.lulus ?? [], arahan = st.arahan ?? [];
    let t = `Menunggu kelulusan: ${lulus.length}\nArahan belum siap: ${arahan.length}`;
    if (arahan.length) t += "\n\n" + arahan.slice(0, 10).map((a: any) => `- ${NAMA[a.agent] ?? a.agent} (${a.status === "sedang" ? "sedang dibuat" : "menunggu"}): ${a.arahan}`).join("\n");
    await hantar(chat, t);
    for (const k of lulus.slice(0, 5)) {
      await hantar(chat, `${NAMA[k.agent] ?? k.agent}: ${k.tajuk}${k.pautan ? "\n" + k.pautan : ""}`, butangLulus(k.id));
    }
    if (lulus.length > 5) await hantar(chat, `+${lulus.length - 5} lagi di Pejabat AI: ${PEJABAT}`);
    return;
  }

  const agent = cmd.startsWith("/") ? AGEN[cmd.slice(1)] : undefined;
  if (agent) {
    if (isi.length < 3) return hantar(chat, `Tulis arahan selepas ${cmd}. Contoh: ${cmd} semak follow-up yang dah lewat`);
    await rpc("ai_tg_arahan", { p_chat: chat, p_agent: agent, p_arahan: isi });
    return hantar(chat, `Arahan diterima untuk ${NAMA[agent]}. ` + (AKTIF.includes(agent) ? "Akan dijalankan pada larian seterusnya." : "Agent ini belum aktif, arahan disimpan dahulu."));
  }

  if (!cmd.startsWith("/")) {
    const st = await rpc("ai_tg_status", { p_chat: chat });
    if (st.menunggu_pinda) {
      const tajuk = await rpc("ai_tg_putus", { p_chat: chat, p_id: st.menunggu_pinda, p_status: "pinda", p_nota: teks });
      return hantar(chat, `Dihantar semula kepada agent untuk dipinda: ${tajuk}`);
    }
  }
  return hantar(chat, "Saya tak faham mesej tu.\n\n" + BANTUAN);
}

async function butang(q: any) {
  const chat: number = q.message.chat.id;
  const [jenis, id] = String(q.data ?? "").split(":");
  try {
    if (!UUID.test(id ?? "")) throw new Error("Butang tidak sah");
    if (jenis === "l") {
      const tajuk = await rpc("ai_tg_putus", { p_chat: chat, p_id: id, p_status: "lulus" });
      await tg("answerCallbackQuery", { callback_query_id: q.id, text: "Diluluskan" });
      await tg("editMessageReplyMarkup", { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } });
      // Mesej "sedia dihantar" dengan butang WhatsApp datang dari trigger DB (sama untuk Pejabat AI dan Telegram)
      if (String(tajuk).startsWith("Item ini sudah")) await hantar(chat, String(tajuk));
    } else if (jenis === "p") {
      await rpc("ai_tg_set_pinda", { p_chat: chat, p_id: id });
      await tg("answerCallbackQuery", { callback_query_id: q.id });
      await tg("editMessageReplyMarkup", { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } });
      await hantar(chat, "Tulis apa yang perlu dipinda, dalam satu mesej:", { reply_markup: { force_reply: true } });
    }
  } catch (e) {
    await tg("answerCallbackQuery", { callback_query_id: q.id, text: ralatMesej(e).slice(0, 180), show_alert: true });
  }
}

async function notify(body: any) {
  if (!UUID.test(String(body?.id ?? ""))) return;
  const chats = await db("ai_telegram?select=chat_id");
  if (!chats?.length) return;
  let teks = "";
  let extra: Record<string, unknown> = {};
  if (body.jadual === "ai_kelulusan" && body.op === "UPDATE") {
    const [k] = await db(`ai_kelulusan?id=eq.${body.id}&select=id,agent,tajuk,status,wa_no,teks_wa`);
    if (!k || k.status !== "lulus") return;
    if (k.teks_wa && k.wa_no) {
      teks = `Diluluskan: ${k.tajuk}\n\nTekan butang untuk buka WhatsApp dengan mesej yang dah siap. Semak sekali lagi, kemudian hantar.`;
      extra = { reply_markup: { inline_keyboard: [[{ text: "Buka WhatsApp", url: `https://wa.me/${k.wa_no}?text=${encodeURIComponent(k.teks_wa)}` }]] } };
    } else if (k.teks_wa) {
      teks = `Diluluskan: ${k.tajuk}\n\nNombor PIC tiada dalam rekod. Salin mesej di bawah dan hantar sendiri:\n\n${k.teks_wa}`;
    } else {
      teks = `Diluluskan: ${k.tajuk}`;
    }
  } else if (body.jadual === "ai_kelulusan") {
    const [k] = await db(`ai_kelulusan?id=eq.${body.id}&select=id,agent,tajuk,butiran,pautan,status`);
    if (!k || k.status !== "menunggu") return;
    teks = `Kelulusan baru dari ${NAMA[k.agent] ?? k.agent}\n\n${k.tajuk}${k.butiran ? "\n" + k.butiran : ""}${k.pautan ? "\n" + k.pautan : ""}`;
    extra = butangLulus(k.id);
  } else if (body.jadual === "ai_arahan") {
    const [a] = await db(`ai_arahan?id=eq.${body.id}&select=agent,arahan,status,hasil`);
    if (!a) return;
    teks = `Arahan ${a.status === "siap" ? "siap" : "gagal"} (${NAMA[a.agent] ?? a.agent})\n\n${a.arahan}${a.hasil ? "\n\nHasil: " + a.hasil : ""}`;
  } else return;
  for (const c of chats) await hantar(c.chat_id, teks, extra);
}

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  let r = "";
  try { r = await rahsia(); } catch (e) { console.error("rahsia", e); return new Response("db", { status: 503 }); }
  if (!r) return new Response("belum sedia", { status: 503 });

  if (url.searchParams.get("notify")) {
    if (req.headers.get("x-ai-office-secret") !== r) return new Response("forbidden", { status: 403 });
    try { await notify(await req.json()); } catch (e) { console.error("notify", e); }
    return new Response("ok");
  }

  if (url.searchParams.get("pasang")) {
    if (req.headers.get("x-ai-office-secret") !== r) return new Response("forbidden", { status: 403 });
    try {
      const hook = await tg("setWebhook", { url: `${SB_URL}/functions/v1/telegram-bot`, secret_token: r, allowed_updates: ["message", "callback_query"], drop_pending_updates: true });
      const cmds = await tg("setMyCommands", { commands: [
        { command: "outreach", description: "Arahan kepada agent Outreach" },
        { command: "cmo", description: "Arahan kepada agent CMO" },
        { command: "hyb", description: "Arahan kepada agent SSG / HYB" },
        { command: "suloh", description: "Arahan kepada agent SuLoh" },
        { command: "multimedia", description: "Arahan kepada agent Multimedia" },
        { command: "status", description: "Kelulusan dan arahan tertunggak" },
        { command: "bantuan", description: "Senarai arahan" },
      ] });
      const me = await tg("getMe", {});
      return Response.json({ hook, cmds, bot: me?.result?.username ?? null });
    } catch (e) {
      return Response.json({ ralat: ralatMesej(e), ada_token: token().length > 0 }, { status: 500 });
    }
  }

  if (req.headers.get("x-telegram-bot-api-secret-token") !== r) return new Response("forbidden", { status: 403 });
  let u: any = null;
  try { u = await req.json(); } catch { return new Response("ok"); }
  try {
    if (u?.callback_query) await butang(u.callback_query);
    else if (u?.message?.text) await mesej(u.message);
  } catch (e) {
    console.error("webhook", e);
    const chat = u?.message?.chat?.id;
    if (chat) { try { await hantar(chat, "Maaf, ada ralat: " + ralatMesej(e).slice(0, 300)); } catch { /* abaikan */ } }
  }
  return new Response("ok");
});
