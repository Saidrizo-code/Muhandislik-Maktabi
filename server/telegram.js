/**
 * Telegram guruhga oddiy matnli xabar yuboradi.
 */
export async function sendTelegramMessage({ token, chatId, text }) {
  if (!token) return { ok: false, status: 'no_token' };
  if (!chatId) return { ok: false, status: 'no_group' };
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: String(chatId), text: String(text).slice(0, 4000) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      console.error('Telegram xatosi:', data.description || res.status);
      return { ok: false, status: 'failed', error: data.description || `HTTP ${res.status}` };
    }
    return { ok: true, status: 'sent' };
  } catch (err) {
    console.error('Telegram xatosi:', err.message);
    return { ok: false, status: 'failed', error: err.message };
  }
}

/**
 * Telegram guruhga rasm va izoh yuboradi.
 * Token yoki guruh ID si bo'lmasa { ok: false, status: 'not_configured' } qaytaradi.
 */
export async function sendTelegramPhoto({ token, chatId, caption, photoBuffer }) {
  if (!token) return { ok: false, status: 'no_token' };
  if (!chatId) return { ok: false, status: 'no_group' };
  try {
    const form = new FormData();
    form.append('chat_id', String(chatId));
    form.append('caption', String(caption).slice(0, 1000));
    form.append('photo', new Blob([photoBuffer], { type: 'image/jpeg' }), 'photo.jpg');
    const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
      method: 'POST',
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      console.error('Telegram xatosi:', data.description || res.status);
      return { ok: false, status: 'failed', error: data.description || `HTTP ${res.status}` };
    }
    return { ok: true, status: 'sent' };
  } catch (err) {
    console.error('Telegram xatosi:', err.message);
    return { ok: false, status: 'failed', error: err.message };
  }
}
