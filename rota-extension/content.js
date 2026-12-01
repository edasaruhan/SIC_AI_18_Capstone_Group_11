// Rota: YouTube'da niyetten sapmayı canlı yakalayan Chrome eklentisi (Grup 11, Innovation Campus)
(() => {
  if (window.__rotaLoaded) return;
  window.__rotaLoaded = true;

  // ---------- ayarlar ----------
  const REACH = 0.6;           // bu uyumun üstü "niyete ulaştı"
  const SESSION_GAP = 30 * 60 * 1000; // 30 dk hareketsizlikten sonra yeni oturum

  // ---------- metin işleme ----------
  const STOP = new Set(['ve', 'ile', 'icin', 'nasil', 'bir', 'bu', 'su', 'da', 'de', 'mi', 'mu', 'ne', 'en', 'cok', 'daha',
    'gibi', 'olan', 'yapilir', 'yapimi', 'the', 'and', 'for', 'how', 'with', 'video', 'videosu', 'izle', 'shorts', 'youtube',
    'official', 'full', 'hd', 'yeni', 'part', 'bolum', 'kisim', 'dakika', 'dakikada']);
  const TOPICS = {
    yemek: ['tarif', 'tarifi', 'yemek', 'yemegi', 'corba', 'mutfak', 'pisir', 'malzeme', 'firin', 'kek', 'pasta', 'tatli', 'sos',
      'salata', 'borek', 'kahvalti', 'recipe', 'cook', 'cooking', 'soup', 'mercimek', 'ezogelin', 'pilav'],
    ders: ['ders', 'konu', 'anlatim', 'soru', 'cozum', 'sinav', 'turev', 'integral', 'limit', 'matematik', 'fizik', 'kimya',
      'biyoloji', 'yks', 'tyt', 'ayt', 'kpss', 'vize', 'final', 'lecture', 'tutorial', 'study', 'calculus', 'devre', 'odev'],
    muzik: ['muzik', 'sarki', 'klip', 'konser', 'playlist', 'lofi', 'album', 'music', 'song', 'cover', 'akustik'],
    haber: ['haber', 'gundem', 'ekonomi', 'news', 'politika', 'secim', 'son', 'gelisme'],
    spor: ['mac', 'futbol', 'basketbol', 'gol', 'ozet', 'derbi', 'lig', 'transfer', 'sport', 'antrenman', 'kosu'],
    teknoloji: ['telefon', 'inceleme', 'teknoloji', 'bilgisayar', 'laptop', 'review', 'iphone', 'android', 'yazilim', 'kodlama', 'python']
  };
  const TR = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u', 'â': 'a', 'î': 'i', 'û': 'u' };
  const norm = s => (s || '').toLocaleLowerCase('tr').replace(/[çğıöşüâîû]/g, c => TR[c])
    .normalize('NFD').replace(/[̀-ͯ]/g, '');
  const stem = w => (w.length > 5 ? w.slice(0, 5) : w);   // Türkçe ekler için kaba gövdeleme
  const tokens = s => norm(s).split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !STOP.has(w)).map(stem);
  const TOPIC_STEMS = Object.fromEntries(Object.entries(TOPICS).map(([k, ws]) => [k, new Set(ws.map(stem))]));

  function topicOf(toks) {
    let best = null, n = 0;
    for (const [k, set] of Object.entries(TOPIC_STEMS)) {
      const c = toks.filter(t => set.has(t)).length;
      if (c > n) { best = k; n = c; }
    }
    return best;
  }

  // niyet ile video arasındaki uyum (0-1)
  function similarity(intent, v) {
    const it = [...new Set(tokens(intent))];
    if (!it.length) return 0;
    const tt = new Set(tokens(v.title));
    const dt = new Set(tokens(v.desc + ' ' + v.channel));
    let hits = 0;
    for (const t of it) hits += tt.has(t) ? 1 : dt.has(t) ? 0.5 : 0;
    const base = hits / it.length;
    const topic = topicOf(it);
    let bonus = 0;
    if (topic) {
      const all = [...tt, ...dt];
      const c = all.filter(t => TOPIC_STEMS[topic].has(t)).length;
      bonus = c >= 2 ? 0.35 : c === 1 ? 0.15 : 0;
    }
    return Math.min(1, base * 0.85 + bonus);
  }

  // ---------- dil modeli (SBERT, offscreen sayfada çalışır) ----------
  // Kosinüs benzerliğini 0-1 uyuma çeviren kalibrasyon: 0.05 ve altı = %0, 0.60 ve üstü = %100
  const SEM_LO = 0.05, SEM_HI = 0.60;
  let model = { state: 'idle', progress: 0 };
  const ask = (msg, ms = 30000) => new Promise(res => {
    const timer = setTimeout(() => res({ error: 'timeout' }), ms);
    try {
      chrome.runtime.sendMessage({ ...msg, target: 'bg' }, r => {
        clearTimeout(timer);
        res(chrome.runtime.lastError ? { error: chrome.runtime.lastError.message } : (r || { error: 'empty' }));
      });
    } catch (e) { clearTimeout(timer); res({ error: String(e) }); }
  });
  function updateModelLine() {
    const el = root.querySelector('.model');
    if (el) el.textContent = modelText();
  }
  const modelText = () => model.state === 'ready' ? 'Dil modeli (SBERT): hazır'
    : model.state === 'error' ? 'Dil modeli yüklenemedi: kelime eşleştirme kullanılıyor'
    : 'Dil modeli indiriliyor: %' + Math.round((model.progress || 0) * 100) + ' (ilk seferde bir kez)';
  async function pollModel() {
    const r = await ask({ type: model.state === 'idle' ? 'warmup' : 'status' }, 10000);
    if (r && r.state) model = r;
    // niyet penceresi açıkken bütün arayüzü yeniden çizme: yazılan metin silinmesin
    // panel açık olsa da sadece model satırını güncelle: açık menüler ve yazılan metin bozulmasın
    updateModelLine();
    if (model.state !== 'ready' && model.state !== 'error') setTimeout(pollModel, 1500);
  }
  const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
  const GENERIC = /(^|\s)(video|videosu|videolar|videoları|izle|izlemek|izleyeceğim|bakmak|bakacağım|için|istiyorum|youtube|hakkında|bir|şey)(?=\s|$)/giu;
  async function semantic(intent, v) {
    if (model.state !== 'ready') return null;
    const core = intent.replace(GENERIC, ' ').replace(GENERIC, ' ').replace(/\s+/g, ' ').trim() || intent;   // "Elektronik videosu" -> "Elektronik"
    const texts = [core, v.title];
    const ctx = (v.title + '. ' + v.channel + '. ' + v.desc.slice(0, 200)).trim();
    if (v.desc || v.channel) texts.push(ctx);
    const r = await ask({ type: 'embed', texts });
    if (!r || !r.vectors) return null;
    const [iv, ...rest] = r.vectors;
    const cos = Math.max(dot(iv, rest[0]), rest[1] ? 0.9 * dot(iv, rest[1]) : -1);   // başlık öncelikli, açıklama 0.9 ağırlıklı        // vektörler normalize, nokta çarpımı = kosinüs
    return { cos, s: Math.max(0, Math.min(1, (cos - SEM_LO) / (SEM_HI - SEM_LO))) };
  }

  // ---------- durum ----------
  let S = { intent: '', history: [], snoozeUntil: 0, need: 2, th: 0.3, last: 0, nudged: false, collapsed: false };
  const save = () => { try { chrome.storage.local.set({ rota: S }); } catch (e) { } };
  const load = () => new Promise(r => { try { chrome.storage.local.get('rota', d => r(d && d.rota)); } catch (e) { r(null); } });

  // ---------- arayüz (YouTube stillerinden ayrık shadow DOM) ----------
  const host = document.createElement('div');
  host.id = 'rota-root';
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
  <style>
    *{box-sizing:border-box;font-family:'Roboto','Segoe UI',Arial,sans-serif}
    .panel{pointer-events:auto;position:fixed;left:16px;bottom:16px;width:310px;background:#0E1420;color:#EEF1F5;border-radius:18px;padding:14px 16px;box-shadow:0 10px 30px rgba(0,0,0,.35);font-size:13px}
    .top{display:flex;align-items:center;justify-content:space-between;gap:8px}
    .logo{font-size:18px;font-weight:800;letter-spacing:-.02em}
    .pill{border-radius:999px;padding:3px 10px;font-weight:700;font-size:12px;white-space:nowrap}
    .ok{background:rgba(91,140,255,.18);color:#8FB0FF}.warn{background:rgba(255,106,43,.2);color:#FF8A57}.off{background:#FF6A2B;color:#121826}
    .intent{margin:8px 0 2px;font-size:15px;font-weight:700;line-height:1.3}
    .model{font-size:11px;color:#9AA7BA;margin-bottom:4px}
    svg{display:block;width:100%;height:84px}
    ol{list-style:none;margin:6px 0 0;padding:0;max-height:112px;overflow:auto}
    li{display:flex;justify-content:space-between;gap:8px;padding:3px 0;border-top:1px solid #222C3D}
    li span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    li b{white-space:nowrap}
    .row{display:flex;gap:6px;margin-top:10px;align-items:center;flex-wrap:wrap}
    button{cursor:pointer;border-radius:999px;border:1px solid #3A465C;background:transparent;color:#EEF1F5;padding:6px 12px;font-size:12px;font-weight:600}
    button:hover{background:#1C2638}
    select{background:#151D2B;color:#EEF1F5;border:1px solid #3A465C;border-radius:8px;padding:4px;font-size:12px}
    .mini{pointer-events:auto;position:fixed;left:16px;bottom:16px;background:#0E1420;color:#EEF1F5;border-radius:999px;padding:10px 16px;font-weight:800;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.3)}
    .veil{pointer-events:auto;position:fixed;inset:0;background:rgba(14,20,32,.6);display:flex;align-items:center;justify-content:center}
    .card{background:#FBFAF6;color:#121826;border-radius:24px;padding:26px;width:min(460px,92vw)}
    .card h2{margin:0 0 6px;font-size:28px;letter-spacing:-.02em}
    .card p{margin:0 0 14px;color:#525D6E;font-size:15px}
    .card input{width:100%;font-size:18px;padding:12px 14px;border:2px solid #2459D8;border-radius:14px;outline:none}
    .chips{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0 16px}
    .chips button{color:#121826;background:#EEEAE0;border-color:#D9D3C6;font-size:13px}
    .go{background:#2459D8;border-color:#2459D8;color:#fff;font-size:15px;padding:10px 18px}
    .go:hover{background:#1d4cbd}
    .skip{color:#525D6E;border-color:#C9C2B3;font-size:13px}
    .nudge{pointer-events:auto;position:fixed;top:72px;left:50%;transform:translateX(-50%);width:min(440px,92vw);background:#FF6A2B;color:#121826;border-radius:22px;padding:20px 22px;box-shadow:0 14px 40px rgba(0,0,0,.4)}
    .nudge h3{margin:0 0 6px;font-size:26px;letter-spacing:-.02em}
    .nudge p{margin:0 0 10px;font-size:15px}
    .kind{display:inline-block;background:rgba(18,24,38,.14);border-radius:999px;padding:3px 10px;font-size:13px;font-weight:700;margin-bottom:12px}
    .nudge button{width:100%;margin-top:8px;font-size:15px;padding:10px;border-color:#121826;color:#121826}
    .nudge .back{background:#121826;color:#FBFAF6}
  </style>
  <div id="ui"></div>`;
  const ui = root.getElementById('ui');
  (document.body || document.documentElement).appendChild(host);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let showIntent = false, nudge = null;

  function trailingOff() {
    let n = 0;
    for (let i = S.history.length - 1; i >= 0 && S.history[i].s < (S.th || 0.3); i--) n++;
    return n;
  }

  function chart() {
    const h = S.history.slice(-12), W = 278, H = 84, L = 4, R = 4, T = 6, B = 6;
    const n = Math.max(6, h.length);
    const x = i => L + (W - L - R) * (i / (n - 1)), y = v => T + (H - T - B) * (1 - v);
    let g = `<line x1="0" x2="${W}" y1="${y((S.th || 0.3))}" y2="${y((S.th || 0.3))}" stroke="#FF6A2B" stroke-dasharray="4 4"/>`;
    if (h.length > 1) g += `<polyline points="${h.map((p, i) => x(i) + ',' + y(p.s)).join(' ')}" fill="none" stroke="#9AA7BA" stroke-width="2"/>`;
    h.forEach((p, i) => g += `<circle cx="${x(i)}" cy="${y(p.s)}" r="5" fill="${p.s >= (S.th || 0.3) ? '#5B8CFF' : '#FF6A2B'}"/>`);
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${g}</svg>`;
  }

  function render() {
    let html = '';
    if (S.intent) {
      if (S.collapsed) {
        html += `<div class="mini" id="expand">Rota</div>`;
      } else {
        const off = trailingOff();
        const st = nudge ? ['off', 'Rotadan çıktın'] : off > 0 ? ['warn', 'Rotadan uzaklaşıyor'] : ['ok', 'Rotada'];
        html += `<div class="panel">
          <div class="top"><span class="logo">Rota</span><span class="pill ${st[0]}">${st[1]}</span></div>
          <div class="intent">“${esc(S.intent)}”</div>
          <div class="model">${model.state === 'ready' ? 'Dil modeli (SBERT): hazır' : model.state === 'error' ? 'Dil modeli yüklenemedi: kelime eşleştirme kullanılıyor' : 'Dil modeli indiriliyor: %' + Math.round((model.progress || 0) * 100) + ' (ilk seferde bir kez)'}</div>
          ${chart()}
          <ol>${S.history.slice(-6).reverse().map(h => `<li title="${esc(h.title + (h.sem != null ? ' · anlam %' + Math.round(h.sem * 100) + ' (kosinüs ' + h.cos.toFixed(2) + ')' : '') + ' · kelime %' + Math.round((h.lex || 0) * 100))}"><span>${esc(h.title)}</span><b style="color:${h.s >= (S.th || 0.3) ? '#8FB0FF' : '#FF8A57'}">%${Math.round(h.s * 100)}</b></li>`).join('') || '<li><span>Bir video aç</span><b></b></li>'}</ol>
          <div class="row">
            <button id="new">Yeni niyet</button>
            <label>Eşik: <select id="th">${[0.2, 0.3, 0.4].map(k => `<option value="${k}" ${(S.th || 0.3) === k ? 'selected' : ''}>%${k * 100}</option>`).join('')}</select></label>
            <label>Uyar: <select id="need">${[2, 3, 4].map(k => `<option value="${k}" ${S.need === k ? 'selected' : ''}>${k} video</option>`).join('')}</select></label>
            <button id="hide">Küçült</button>
          </div>
        </div>`;
      }
    }
    if (showIntent) {
      html += `<div class="veil"><form class="card" id="f">
        <h2>Bugün ne için buradasın?</h2>
        <p>Bir cümle yeterli. Rota bunu senin rotan olarak kullanır.</p>
        <input id="in" placeholder="ör. mercimek çorbası tarifi" autocomplete="off" value="${esc(S.intent)}">
        <div class="chips">${['mercimek çorbası tarifi', 'türev konu anlatımı', 'günün haberleri', 'derbi maç özeti'].map(c => `<button type="button" class="chip">${c}</button>`).join('')}</div>
        <div class="row"><button class="go" type="submit">Başla</button><button class="skip" type="button" id="skip">Bu sefer sorma</button></div>
      </form></div>`;
    }
    if (nudge) {
      html += `<div class="nudge">
        <h3>Rotadan çıktın</h3>
        <p>“${esc(S.intent)}” için gelmiştin. Son ${nudge.n} video başka konularda.</p>
        <div class="kind">${nudge.kind === 'reach' ? 'Ulaşıp kayma: amacına ulaştın, sonra akış seni sürükledi' : 'Hiç ulaşamama: aradığın içeriğe hiç varmadın'}</div>
        <button class="back" id="back">Rotaya dön</button>
        <button id="cont">Bilinçli devam ediyorum</button>
      </div>`;
    }
    // yeniden çizmeden önce yazılmakta olan niyeti ve imleci sakla
    const old = root.getElementById('in');
    const typed = old ? { v: old.value, a: old.selectionStart, b: old.selectionEnd, f: root.activeElement === old } : null;
    ui.innerHTML = html;
    const $ = id => root.getElementById(id);
    if (typed && $('in')) {
      const n = $('in');
      n.value = typed.v;
      if (typed.f) { n.focus(); try { n.setSelectionRange(typed.a, typed.b); } catch (e) { } }
    }
    if ($('expand')) $('expand').onclick = () => { S.collapsed = false; save(); render(); };
    if ($('hide')) $('hide').onclick = () => { S.collapsed = true; save(); render(); };
    if ($('new')) $('new').onclick = () => { showIntent = true; render(); };
    if ($('need')) $('need').onchange = e => { S.need = +e.target.value; save(); };
    if ($('th')) $('th').onchange = e => { S.th = +e.target.value; save(); render(); };
    if ($('f')) {
      const input = $('in');
      if (!typed) setTimeout(() => input.focus(), 50);   // sadece pencere ilk açıldığında odakla
      root.querySelectorAll('.chip').forEach(b => b.onclick = () => { input.value = b.textContent; input.focus(); });
      $('f').onsubmit = e => { e.preventDefault(); startSession(input.value.trim()); };
      $('skip').onclick = () => { showIntent = false; S.last = Date.now(); save(); render(); };
      input.addEventListener('keydown', e => e.stopPropagation(), true);   // YouTube kısayollarını engelle
      input.addEventListener('keyup', e => e.stopPropagation(), true);
      input.addEventListener('keypress', e => e.stopPropagation(), true);
    }
    if ($('back')) $('back').onclick = () => {
      nudge = null; S.snoozeUntil = S.history.length; S.nudged = false; save();
      location.href = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(S.intent);
    };
    if ($('cont')) $('cont').onclick = () => {
      nudge = null; S.snoozeUntil = S.history.length + 5; save(); render();
      const v = document.querySelector('video'); if (v) v.play().catch(() => { });
    };
  }

  function startSession(text) {
    if (!text) return;
    S = { ...S, intent: text, history: [], snoozeUntil: 0, last: Date.now(), collapsed: false };
    showIntent = false; nudge = null; lastId = null;
    save(); render();
    handleUrl(true);
  }

  // ---------- video tespiti ----------
  const videoId = () => {
    const u = new URL(location.href);
    if (u.pathname === '/watch') return u.searchParams.get('v');
    const m = u.pathname.match(/^\/shorts\/([^/?]+)/);
    return m ? m[1] : null;
  };
  const cleanTitle = t => (t || '').replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/, '').trim();
  let lastId = null, lastTitle = '';

  function readMeta(id, tries) {
    let title = cleanTitle(document.title);
    if (location.pathname.startsWith('/shorts/')) {
      const el = document.querySelector('ytd-reel-video-renderer[is-active] h2, yt-shorts-video-title-view-model h2, .ytShortsVideoTitleViewModelShortsVideoTitle');
      if (el && el.textContent.trim()) title = el.textContent.trim();
    } else {
      const el = document.querySelector('ytd-watch-metadata h1 yt-formatted-string, h1.ytd-watch-metadata');
      if (el && el.textContent.trim()) title = el.textContent.trim();
    }
    const fresh = title && title !== 'YouTube' && title !== lastTitle;
    if (!fresh && tries < 10) return setTimeout(() => readMeta(id, tries + 1), 500);
    if (!title || title === 'YouTube') return;
    const desc = (document.querySelector('ytd-watch-metadata #description-inline-expander, ytd-watch-metadata #description') || {}).innerText || '';
    const channel = (document.querySelector('ytd-watch-metadata ytd-channel-name a, #owner ytd-channel-name a') || {}).textContent || '';
    onVideo({ id, title, desc: desc.slice(0, 800), channel });
  }

  let queue = Promise.resolve();
  function onVideo(v) { queue = queue.then(() => scoreVideo(v)).catch(() => { }); }

  async function scoreVideo(v) {
    if (!S.intent) return;
    lastTitle = v.title;
    const lex = similarity(S.intent, v);                 // yedek: kelime ve konu eşleştirmesi
    const sem = await semantic(S.intent, v);             // asıl: SBERT anlam benzerliği
    const s = sem ? Math.max(sem.s, lex) : lex;
    S.history.push({ id: v.id, title: v.title, s, sem: sem ? sem.s : null, cos: sem ? sem.cos : null, lex, m: sem ? 'model' : 'kelime' });
    S.last = Date.now();
    const off = trailingOff();
    if (!nudge && off >= S.need && S.history.length >= S.snoozeUntil + off) {
      nudge = { n: off, kind: S.history.some(h => h.s >= REACH) ? 'reach' : 'never' };
      const vid = document.querySelector('video'); if (vid) vid.pause();
    }
    save(); render();
  }

  function handleUrl(force) {
    const id = videoId();
    if (!id || (!force && id === lastId)) return;
    lastId = id;
    if (S.intent && !showIntent) readMeta(id, 0);
  }

  // YouTube tek sayfalık bir uygulama: hem olayı hem adresi izle
  document.addEventListener('yt-navigate-finish', () => handleUrl(false));
  let href = location.href;
  setInterval(() => { if (location.href !== href) { href = location.href; handleUrl(false); } }, 700);

  // ---------- başlangıç ----------
  load().then(saved => {
    if (saved) S = { ...S, ...saved };
    if (!S.intent || Date.now() - (S.last || 0) > SESSION_GAP) {
      S.history = []; S.snoozeUntil = 0;
      showIntent = true;
    } else {
      // aynı oturum sürüyor: şu anki videoyu tekrar sayma
      const h = S.history[S.history.length - 1];
      if (h && h.id === videoId()) { lastId = h.id; lastTitle = h.title; }
    }
    render();
    handleUrl(false);
    pollModel();
  });
})();
