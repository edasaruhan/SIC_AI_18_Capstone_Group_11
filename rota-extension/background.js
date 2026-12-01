// Rota arka plan: içerik betiğinden gelen istekleri dil modelinin çalıştığı offscreen sayfaya iletir.
let creating = null;

async function ensureOffscreen() {
  const ctx = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (ctx.length) return;
  if (!creating) {
    creating = chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['WORKERS'],
      justification: 'Çok dilli cümle modelini (SBERT) tarayıcıda çalıştırmak için'
    }).finally(() => { creating = null; });
  }
  await creating;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.target !== 'bg') return;
  (async () => {
    await ensureOffscreen();
    const res = await chrome.runtime.sendMessage({ ...msg, target: 'offscreen' });
    sendResponse(res);
  })().catch(e => sendResponse({ error: String(e) }));
  return true;
});
