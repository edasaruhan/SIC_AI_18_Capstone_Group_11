chrome.storage.local.get('rota', d => {
  const s = d && d.rota;
  const intentEl = document.getElementById('intent-val');
  const metaEl = document.getElementById('meta-row');
  if (s && s.explore) {
    intentEl.textContent = 'Keşif modu (serbest gezinme)';
    metaEl.textContent = `İzlenen: ${(s.history || []).length} video · Sapma uyarısı kapalı`;
  } else if (s && s.intent) {
    intentEl.textContent = '“' + s.intent + '”';
    const hist = s.history || [];
    const avg = hist.length ? Math.round((hist.reduce((a, b) => a + b.s, 0) / hist.length) * 100) : null;
    metaEl.innerHTML = `<span>Video: <b>${hist.length}</b></span>` +
      (avg != null ? `<span>Ort. uyum: <b>%${avg}</b></span>` : '') +
      `<span>Eşik: <b>%${Math.round((s.th || 0.3) * 100)}</b></span>`;
  }
});

document.getElementById('open-yt').onclick = () => {
  chrome.tabs.create({ url: 'https://www.youtube.com/' });
};
