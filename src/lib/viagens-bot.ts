import type { SupabaseClient } from "@supabase/supabase-js";

// Bot "Avaner Viagens" — mesmo padrão do Financeiro, token e tabelas próprios.
// Só entrega os avisos que as rotinas gravam em viagens_avisos e deixa
// consultar/ajustar a config por comandos. Sem IA.

type Keyboard = { inline_keyboard: { text: string; callback_data: string }[][] };
const TOKEN = () => process.env.VIAGENS_BOT_TOKEN || "";

export async function vSend(chatId: number, text: string, keyboard?: Keyboard): Promise<void> {
  await fetch(`https://api.telegram.org/bot${TOKEN()}/sendMessage`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", reply_markup: keyboard }),
  });
}
export async function vEdit(chatId: number, messageId: number, text: string): Promise<void> {
  await fetch(`https://api.telegram.org/bot${TOKEN()}/editMessageText`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, message_id: messageId, text, parse_mode: "HTML" }),
  });
}
export async function vAnswer(callbackId: string, text?: string): Promise<void> {
  await fetch(`https://api.telegram.org/bot${TOKEN()}/answerCallbackQuery`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ callback_query_id: callbackId, text }),
  });
}

export function idsLiberados(): number[] {
  return (process.env.VIAGENS_ALLOWED_IDS || "")
    .split(/[,\s]+/).map((s) => parseInt(s, 10)).filter((n) => Number.isFinite(n));
}
export function liberado(chatId: number): boolean {
  const ids = idsLiberados();
  return ids.length > 0 && ids.includes(chatId);
}

async function getCfg(db: SupabaseClient): Promise<any> {
  const { data } = await db.from("viagens_config").select("*").eq("id", 1).maybeSingle();
  return data;
}

function esc(s: unknown): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function fmtReais(v: number): string { return "R$ " + Number(v).toLocaleString("pt-BR"); }
function parseValor(txt: string): number | null {
  const m = String(txt).replace(/r\$/i, "").replace(/\s/g, "");
  const norm = m.replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const v = parseFloat(norm);
  return Number.isFinite(v) && v > 0 ? Math.round(v) : null;
}
const EMOJI: Record<string, string> = { verde: "🟢", amarelo: "🟡", vermelho: "🔴", info: "✈️" };
function formatAviso(a: any): string {
  let t = `${EMOJI[a.sinal] || "✈️"} <b>${esc(a.titulo)}</b>\n\n${esc(a.mensagem)}`;
  if (a.link) t += `\n\n🔗 ${esc(a.link)}`;
  return t;
}

const AJUDA =
  "✈️ <b>Avaner Viagens</b>\nEu te aviso quando aparece uma boa oportunidade de passagem/pontos. Não pesquiso nada — só entrego os avisos e guardo sua configuração.\n\n" +
  "<b>Comandos</b>\n/viagem — destino, datas e tetos\n/ultimo — reenvia o último aviso\n/historico — últimos 5 avisos\n/tetos — tetos por cidade (e mudar)\n/pontos — saldos de pontos (e mudar)\n/datas — datas da viagem (e mudar)\n/pausar e /ativar — liga/desliga o agente\n/teste — cria um aviso de teste";

function viagemTxt(c: any): string {
  let s = `✈️ <b>${esc(c.destino)}</b>\n`;
  s += `Ida: <b>${c.data_ida}</b> · Volta: <b>${c.data_volta}</b> (flex ${c.flex_dias} dias)\n`;
  s += `${c.passageiros} pessoas · ${c.malas_23kg} malas de 23 kg\n`;
  s += `Status: <b>${c.ativo ? "ativo 🟢" : "pausado ⏸️"}</b>\n\n<b>Tetos (R$):</b>`;
  for (const [k, v] of Object.entries<any>(c.tetos || {})) {
    if (k === "observacao" || typeof v !== "object" || v === null) continue;
    s += `\n• ${k}: bom ${fmtReais(v.bom)} · excelente ${fmtReais(v.excelente)}`;
  }
  if (c.observacoes) s += `\n\n📝 ${esc(c.observacoes)}`;
  return s;
}

async function cmdTetos(chatId: number, c: any, text: string): Promise<void> {
  const parts = text.split(/\s+/).slice(1);
  if (parts.length === 0) {
    let s = "✈️ <b>Tetos por cidade</b>";
    for (const [k, v] of Object.entries<any>(c.tetos || {})) {
      if (k === "observacao" || typeof v !== "object" || v === null) continue;
      s += `\n• <b>${k}</b>: bom ${fmtReais(v.bom)} · excelente ${fmtReais(v.excelente)}`;
    }
    s += "\n\nPra mudar: <code>/tetos goiania bom 13000</code>";
    await vSend(chatId, s); return;
  }
  const cidade = (parts[0] || "").toLowerCase();
  const campo = (parts[1] || "").toLowerCase();
  const alvo = (c.tetos || {})[cidade];
  if (!alvo || typeof alvo !== "object") { await vSend(chatId, `Cidade "${esc(parts[0])}" não existe. Veja em /tetos.`); return; }
  if (campo !== "bom" && campo !== "excelente") { await vSend(chatId, "Use <b>bom</b> ou <b>excelente</b>. Ex: <code>/tetos goiania bom 13000</code>"); return; }
  const valor = parseValor(parts[2] || "");
  if (valor === null) { await vSend(chatId, "Valor inválido. Ex: <code>/tetos goiania bom 13000</code>"); return; }
  if (campo === "bom" && valor <= alvo.excelente) { await vSend(chatId, "O <b>bom</b> tem que ser maior que o <b>excelente</b>."); return; }
  if (campo === "excelente" && valor >= alvo.bom) { await vSend(chatId, "O <b>excelente</b> tem que ser menor que o <b>bom</b>."); return; }
  await vSend(chatId, `Mudar teto de <b>${cidade}</b> (${campo}): ${fmtReais(alvo[campo])} → <b>${fmtReais(valor)}</b>.\n\nConfirma?`, {
    inline_keyboard: [[{ text: "✅ Confirmar", callback_data: `vc|tetos|${cidade}|${campo}|${valor}` }, { text: "✏️ Cancelar", callback_data: "vx" }]],
  });
}

async function cmdPontos(chatId: number, c: any, text: string): Promise<void> {
  const parts = text.split(/\s+/).slice(1);
  if (parts.length === 0) {
    let s = "✈️ <b>Saldos de pontos</b>";
    for (const [k, v] of Object.entries<any>(c.pontos || {})) {
      if (k === "atualizado_em") continue;
      s += `\n• <b>${k}</b>: ${Number(v).toLocaleString("pt-BR")}`;
    }
    s += "\n\nPra mudar: <code>/pontos michael_itau 42000</code>";
    await vSend(chatId, s); return;
  }
  const conta = (parts[0] || "").toLowerCase();
  if (!(conta in (c.pontos || {})) || conta === "atualizado_em") { await vSend(chatId, `Conta "${esc(parts[0])}" não existe. Veja em /pontos.`); return; }
  const valor = parseValor(parts[1] || "");
  if (valor === null) { await vSend(chatId, "Valor inválido. Ex: <code>/pontos michael_itau 42000</code>"); return; }
  await vSend(chatId, `Mudar <b>${conta}</b>: ${Number(c.pontos[conta]).toLocaleString("pt-BR")} → <b>${valor.toLocaleString("pt-BR")}</b> pontos.\n\nConfirma?`, {
    inline_keyboard: [[{ text: "✅ Confirmar", callback_data: `vc|pontos|${conta}||${valor}` }, { text: "✏️ Cancelar", callback_data: "vx" }]],
  });
}

async function cmdDatas(chatId: number, c: any, text: string): Promise<void> {
  const parts = text.split(/\s+/).slice(1);
  if (parts.length === 0) {
    await vSend(chatId, `✈️ <b>Datas</b>\nIda: <b>${c.data_ida}</b>\nVolta: <b>${c.data_volta}</b>\n\nPra mudar: <code>/datas ida 2027-12-20</code> ou <code>/datas volta 2028-01-05</code>`); return;
  }
  const qual = (parts[0] || "").toLowerCase();
  const data = (parts[1] || "").trim();
  if (qual !== "ida" && qual !== "volta") { await vSend(chatId, "Use <b>ida</b> ou <b>volta</b>."); return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) { await vSend(chatId, "Data no formato <b>AAAA-MM-DD</b>. Ex: <code>/datas ida 2027-12-20</code>"); return; }
  const ida = qual === "ida" ? data : c.data_ida;
  const volta = qual === "volta" ? data : c.data_volta;
  if (new Date(volta).getTime() <= new Date(ida).getTime()) { await vSend(chatId, "A <b>volta</b> tem que ser depois da <b>ida</b>."); return; }
  const antigo = qual === "ida" ? c.data_ida : c.data_volta;
  await vSend(chatId, `Mudar <b>${qual}</b>: ${antigo} → <b>${data}</b>.\n\nConfirma?`, {
    inline_keyboard: [[{ text: "✅ Confirmar", callback_data: `vc|datas|${qual}||${data}` }, { text: "✏️ Cancelar", callback_data: "vx" }]],
  });
}

async function propToggle(chatId: number, c: any, novo: boolean): Promise<void> {
  if (c.ativo === novo) { await vSend(chatId, novo ? "O agente já está <b>ativo</b>." : "O agente já está <b>pausado</b>."); return; }
  await vSend(chatId, `${novo ? "Ativar" : "Pausar"} o agente de viagens?\n\nConfirma?`, {
    inline_keyboard: [[{ text: "✅ Confirmar", callback_data: `vc|ativo|||${novo}` }, { text: "✏️ Cancelar", callback_data: "vx" }]],
  });
}

async function enviarUltimo(db: SupabaseClient, chatId: number): Promise<void> {
  const { data } = await db.from("viagens_avisos").select("*").order("criado_em", { ascending: false }).limit(1).maybeSingle();
  if (!data) { await vSend(chatId, "Ainda não há avisos."); return; }
  await vSend(chatId, formatAviso(data));
}
async function historico(db: SupabaseClient, chatId: number): Promise<void> {
  const { data } = await db.from("viagens_avisos").select("criado_em,sinal,titulo").order("criado_em", { ascending: false }).limit(5);
  const lista = (data || []) as any[];
  if (lista.length === 0) { await vSend(chatId, "Ainda não há avisos."); return; }
  let s = "✈️ <b>Últimos avisos</b>";
  for (const a of lista) {
    const d = new Date(a.criado_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
    s += `\n${EMOJI[a.sinal] || "✈️"} ${d} — ${esc(a.titulo)}`;
  }
  await vSend(chatId, s);
}
async function criarTeste(db: SupabaseClient, chatId: number): Promise<void> {
  await db.from("viagens_avisos").insert({
    rotina: "teste", sinal: "info",
    titulo: "Teste do Avaner Viagens",
    mensagem: "Se você está lendo isto no Telegram, o caminho de envio está funcionando.",
  });
  await vSend(chatId, "✅ Aviso de teste criado. Ele deve chegar aqui em até ~2 minutos.");
}

export async function handleText(db: SupabaseClient, chatId: number, raw: string): Promise<void> {
  const text = (raw || "").trim();
  const low = text.toLowerCase();
  const c = await getCfg(db);
  if (!c) { await vSend(chatId, "Configuração não encontrada."); return; }
  if (/^\/(start|ajuda)/.test(low)) { await vSend(chatId, AJUDA); return; }
  if (/^\/viagem/.test(low)) { await vSend(chatId, viagemTxt(c)); return; }
  if (/^\/ultimo/.test(low)) { await enviarUltimo(db, chatId); return; }
  if (/^\/historico/.test(low)) { await historico(db, chatId); return; }
  if (/^\/teste/.test(low)) { await criarTeste(db, chatId); return; }
  if (/^\/pausar/.test(low)) { await propToggle(chatId, c, false); return; }
  if (/^\/ativar/.test(low)) { await propToggle(chatId, c, true); return; }
  if (/^\/tetos/.test(low)) { await cmdTetos(chatId, c, text); return; }
  if (/^\/pontos/.test(low)) { await cmdPontos(chatId, c, text); return; }
  if (/^\/datas/.test(low)) { await cmdDatas(chatId, c, text); return; }
  await vSend(chatId, AJUDA);
}

export async function handleCallback(db: SupabaseClient, chatId: number, msgId: number, data: string): Promise<void> {
  if (data === "vx") { await vEdit(chatId, msgId, "✏️ Cancelado. Nada foi alterado."); return; }
  const [marca, tipo, a, b, valor] = data.split("|");
  if (marca !== "vc") { await vEdit(chatId, msgId, "Ação desconhecida."); return; }
  const c = await getCfg(db);
  if (!c) { await vEdit(chatId, msgId, "Config não encontrada."); return; }
  const now = new Date().toISOString();
  if (tipo === "tetos") {
    const tetos = { ...(c.tetos || {}) };
    tetos[a] = { ...(tetos[a] || {}), [b]: Number(valor) };
    await db.from("viagens_config").update({ tetos, atualizado_em: now }).eq("id", 1);
    await vEdit(chatId, msgId, `✅ Teto de <b>${a}</b> (${b}) atualizado para ${fmtReais(Number(valor))}.`);
  } else if (tipo === "pontos") {
    const pontos = { ...(c.pontos || {}) };
    pontos[a] = Number(valor);
    pontos["atualizado_em"] = now.slice(0, 10);
    await db.from("viagens_config").update({ pontos, atualizado_em: now }).eq("id", 1);
    await vEdit(chatId, msgId, `✅ <b>${a}</b> atualizado para ${Number(valor).toLocaleString("pt-BR")} pontos.`);
  } else if (tipo === "datas") {
    const campo = a === "ida" ? "data_ida" : "data_volta";
    await db.from("viagens_config").update({ [campo]: valor, atualizado_em: now }).eq("id", 1);
    await vEdit(chatId, msgId, `✅ ${a} atualizada para <b>${valor}</b>.`);
  } else if (tipo === "ativo") {
    const novo = valor === "true";
    await db.from("viagens_config").update({ ativo: novo, atualizado_em: now }).eq("id", 1);
    await vEdit(chatId, msgId, novo ? "✅ Agente <b>ativado</b>." : "✅ Agente <b>pausado</b>.");
  } else {
    await vEdit(chatId, msgId, "Ação desconhecida.");
  }
}

export async function enviarPendentes(db: SupabaseClient): Promise<number> {
  const ids = idsLiberados();
  if (ids.length === 0) return 0;
  const dezMin = new Date(Date.now() - 10 * 60000).toISOString();
  await db.from("viagens_avisos").update({ status: "pendente" }).eq("status", "enviando").lt("criado_em", dezMin);
  const { data } = await db.from("viagens_avisos").select("*")
    .or("status.eq.pendente,and(status.eq.erro,tentativas.lt.3)")
    .order("criado_em", { ascending: true }).limit(20);
  let enviados = 0;
  for (const a of (data || []) as any[]) {
    const { data: claim } = await db.from("viagens_avisos").update({ status: "enviando" })
      .eq("id", a.id).eq("status", a.status).select("id").maybeSingle();
    if (!claim) continue;
    try {
      const texto = formatAviso(a);
      for (const cid of ids) await vSend(cid, texto);
      await db.from("viagens_avisos").update({ status: "enviado", enviado_em: new Date().toISOString() }).eq("id", a.id);
      enviados++;
    } catch (e) {
      await db.from("viagens_avisos").update({ status: "erro", erro: e instanceof Error ? e.message : String(e), tentativas: (a.tentativas || 0) + 1 }).eq("id", a.id);
    }
  }
  return enviados;
}
