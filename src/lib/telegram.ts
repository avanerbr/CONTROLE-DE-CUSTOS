// Chamadas à API do Telegram (rodam no servidor). O token vem do ambiente.
type Keyboard = { inline_keyboard: { text: string; callback_data: string }[][] };

function api(method: string): string {
  return `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`;
}

export async function tgSend(chatId: number, text: string, keyboard?: Keyboard): Promise<void> {
  await fetch(api("sendMessage"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      reply_markup: keyboard,
    }),
  });
}

export async function tgEdit(chatId: number, messageId: number, text: string): Promise<void> {
  await fetch(api("editMessageText"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, message_id: messageId, text, parse_mode: "HTML" }),
  });
}

export async function tgAnswer(callbackId: string, text?: string): Promise<void> {
  await fetch(api("answerCallbackQuery"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ callback_query_id: callbackId, text }),
  });
}
