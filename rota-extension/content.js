// Rota 2.2: YouTube'da niyetten sapmayı canlı yakalayan, cihaz içi çok dilli SBERT Chrome eklentisi
// Grup 11 · Samsung Innovation Campus × Yeşilay (Özgür Katıkol, Asya Güney, Deniz Baran Karagöz)
(() => {
  if (window.__rotaLoaded) return;
  window.__rotaLoaded = true;

  // ---------- ayarlar ----------
  const REACH = 0.6;                  // bu uyumun üstü "niyete ulaştı"
  const SESSION_GAP = 30 * 60 * 1000; // 30 dk hareketsizlikten sonra yeni oturum
  const SEM_LO = 0.05, SEM_HI = 0.60; // kosinüs -> %0..%100 ölçekleme

  // Türkçe SAS-SV 10 madde (Kwon vd., 2013; Noyan vd., 2015 — üniversite öğrencileri doğrulaması)
  const SASSV_ITEMS = [
    'Akıllı telefon / ekran kullanımım nedeniyle planladığım işleri aksatıyorum.',
    'Ekran kullanımım yüzünden derslere, ödevlere veya işe odaklanmakta zorlanıyorum.',
    'Uzun süre ekrana bakmaktan boyun, bilek veya göz yorgunluğu hissediyorum.',
    'Telefonum veya video akışım yanımda olmadan durmakta zorlanıyorum.',
    'Bildirimleri veya akışı kontrol edemediğimde huzursuz ve sabırsız oluyorum.',
    'Ekrana bakmadığım anlarda bile aklım izlediğim veya takip ettiğim içeriklerde kalıyor.',
    'Günlük hayatımı olumsuz etkilese bile ekran alışkanlığımdan vazgeçmekte zorlanıyorum.',
    'Yeni içerikleri veya paylaşımları kaçırmamak için akışı sık sık kontrol ediyorum.',
    'Başta niyetlendiğimden çok daha uzun süre video veya akış izlemeye devam ediyorum.',
    'Çevremdekiler ekran karşısında gereğinden fazla zaman geçirdiğimi söylüyor.'
  ];

  // ---------- metin işleme (yedek kelime & konu eşleştirici) ----------
  const STOP = new Set([
    've', 'ile', 'icin', 'nasil', 'bir', 'bu', 'su', 'da', 'de', 'mi', 'mu', 'ne', 'en', 'cok', 'daha',
    'gibi', 'olan', 'yapilir', 'yapimi', 'the', 'and', 'for', 'how', 'with', 'video', 'videosu', 'izle', 'shorts', 'youtube',
    'official', 'full', 'hd', 'yeni', 'part', 'bolum', 'kisim', 'dakika', 'dakikada'
  ]);
  const TOPICS = {
    yemek: ['tarif', 'tarifi', 'yemek', 'yemegi', 'corba', 'mutfak', 'pisir', 'malzeme', 'firin', 'kek', 'pasta', 'tatli', 'sos',
      'salata', 'borek', 'kahvalti', 'recipe', 'cook', 'cooking', 'soup', 'mercimek', 'ezogelin', 'pilav'],
    ders: ['ders', 'konu', 'anlatim', 'soru', 'cozum', 'sinav', 'turev', 'integral', 'limit', 'matematik', 'fizik', 'kimya',
      'biyoloji', 'yks', 'tyt', 'ayt', 'kpss', 'vize', 'final', 'lecture', 'tutorial', 'study', 'calculus', 'devre', 'odev'],
    muzik: ['muzik', 'sarki', 'klip', 'konser', 'playlist', 'lofi', 'album', 'music', 'song', 'cover', 'akustik'],
    haber: ['haber', 'gundem', 'ekonomi', 'news', 'politika', 'secim', 'son', 'gelisme'],
    spor: ['mac', 'futbol', 'basketbol', 'gol', 'ozet', 'derbi', 'lig', 'transfer', 'sport', 'antrenman', 'kosu'],
    teknoloji: ['telefon', 'inceleme', 'teknoloji', 'bilgisayar', 'laptop', 'review', 'iphone', 'android', 'yazilim', 'kodlama',
      'python', 'elektronik', 'arduino', 'devre', 'iot', 'projeleri', 'electronics', 'circuit']
  };
  const TR = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u', 'â': 'a', 'î': 'i', 'û': 'u' };
  const norm = s => (s || '').toLocaleLowerCase('tr').replace(/[çğıöşüâîû]/g, c => TR[c])
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const stem = w => (w.length > 5 ? w.slice(0, 5) : w);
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

  function similarity(intent, v) {
    const it = [...new Set(tokens(intent))];
    if (!it.length) return 0;
    const tt = new Set(tokens(v.title));
    const dt = new Set(tokens((v.desc || '') + ' ' + (v.channel || '')));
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

  const GENERIC = /(^|\s)(video|videosu|videolar|videoları|izle|izlemek|izleyeceğim|bakmak|bakacağım|için|istiyorum|youtube|hakkında|bir|şey)(?=\s|$)/giu;
  const cleanIntent = text => (text || '').replace(GENERIC, ' ').replace(GENERIC, ' ').replace(/\s+/g, ' ').trim() || text;
  const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
  const scaleCos = cos => Math.max(0, Math.min(1, (cos - SEM_LO) / (SEM_HI - SEM_LO)));

  function avgLatencyMs() {
    const times = S.history.map(h => h.ms).filter(x => typeof x === 'number' && x >= 0);
    return times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null;
  }

  function modelStatusMarkup() {
    const pct = Math.round((model.progress || 0) * 100);
    if (model.state === 'ready') {
      const avg = avgLatencyMs();
      return `<div class="m-row"><span class="dot dot-ok"></span><span>SBERT <b>hazır</b>${avg != null ? ` · ${avg} ms` : ' · yerel'}</span></div>`;
    }
    if (model.state === 'error') {
      return `<div class="m-row"><span class="dot dot-warn"></span><span>Kelime eşleştirme aktif (yedek)</span></div>`;
    }
    return `<div class="m-row"><span class="dot dot-load"></span><span>SBERT indiriliyor · <b>%${pct}</b> (tek seferlik)</span></div>
      <div class="pbar"><div class="pfill" style="width:${Math.max(4, pct)}%"></div></div>`;
  }

  function updateModelLine() {
    const el = root.querySelector('.model-box');
    if (el) el.innerHTML = modelStatusMarkup();
  }

  async function pollModel() {
    const prev = model.state;
    const r = await ask({ type: model.state === 'idle' ? 'warmup' : 'status' }, 10000);
    if (r && r.state) model = r;
    updateModelLine();
    if (prev !== 'ready' && model.state === 'ready') scheduleRadar(400);
    if (model.state !== 'ready' && model.state !== 'error') setTimeout(pollModel, 1500);
  }

  async function semantic(intent, v) {
    if (model.state !== 'ready') return null;
    const core = cleanIntent(intent);
    const texts = [core, v.title];
    const ctx = (v.title + '. ' + v.channel + '. ' + v.desc.slice(0, 200)).trim();
    if (v.desc || v.channel) texts.push(ctx);
    const r = await ask({ type: 'embed', texts });
    if (!r || !r.vectors) return null;
    const [iv, ...rest] = r.vectors;
    const cos = Math.max(dot(iv, rest[0]), rest[1] ? 0.9 * dot(iv, rest[1]) : -1);
    return { cos, s: scaleCos(cos), ms: typeof r.ms === 'number' ? r.ms : null };
  }

  // ---------- durum ----------
  const defaultStats = () => ({
    startedAt: Date.now(),
    alerts: 0,
    firstAlertVideoIdx: null,
    backClicks: 0,
    continueClicks: 0,
    modelPredictions: 0,
    fallbackPredictions: 0,
    selfReportDrift: null,       // 'yes' | 'no' | null
    thresholdAdapted: false
  });
  let S = {
    intent: '',
    explore: false,
    history: [],
    snoozeUntil: 0,
    need: 2,
    th: 0.3,
    last: 0,
    collapsed: false,
    side: 'left',
    focusShield: false,          // SwitchTube odak kalkanı
    radar: true,                 // Canlı öneri radarı
    adaptiveDismissed: false,
    sassv: Array(10).fill(null), // 1..6 isteğe bağlı yerel SAS-SV
    stats: defaultStats()
  };
  const save = () => { try { chrome.storage.local.set({ rota: S }); } catch (e) { } };
  const load = () => new Promise(r => { try { chrome.storage.local.get('rota', d => r(d && d.rota)); } catch (e) { r(null); } });

  // ---------- Odak Kalkanı (SwitchTube Focus Filter — YouTube ana DOM) ----------
  function syncFocusShield() {
    let styleEl = document.getElementById('rota-focus-shield-css');
    const active = Boolean(S.focusShield && S.intent && !S.explore);
    if (!active) {
      if (styleEl) styleEl.remove();
      return;
    }
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'rota-focus-shield-css';
      styleEl.textContent = `
        #secondary #related ytd-compact-video-renderer,
        #secondary #related yt-lockup-view-model,
        ytd-browse[page-subtype="home"] ytd-rich-item-renderer,
        ytd-reel-shelf-renderer,
        ytd-rich-shelf-renderer[is-shorts] {
          filter: blur(8px) saturate(0.35) !important;
          opacity: 0.26 !important;
          transition: filter 0.25s ease, opacity 0.25s ease !important;
        }
        #secondary #related ytd-compact-video-renderer:hover,
        #secondary #related yt-lockup-view-model:hover,
        ytd-browse[page-subtype="home"] ytd-rich-item-renderer:hover,
        ytd-reel-shelf-renderer:hover,
        ytd-rich-shelf-renderer[is-shorts]:hover {
          filter: none !important;
          opacity: 1 !important;
        }
      `;
      (document.head || document.documentElement).appendChild(styleEl);
    }
  }

  // ---------- Öneri Radarı (YouTube önerilerine canlı yerel SBERT rozetleri) ----------
  function ensureRadarCss() {
    if (document.getElementById('rota-radar-css')) return;
    const st = document.createElement('style');
    st.id = 'rota-radar-css';
    st.textContent = `
      .rota-radar-badge{
        display:inline-flex !important;align-items:center !important;gap:4px !important;
        margin-top:4px !important;padding:2px 7px !important;border-radius:999px !important;
        font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif !important;
        font-size:11px !important;font-weight:700 !important;line-height:1.35 !important;
        letter-spacing:.01em !important;width:fit-content !important;pointer-events:none !important;
      }
      .rota-radar-ok{background:rgba(37,99,235,.18) !important;color:#60A5FA !important;border:1px solid rgba(59,130,246,.42) !important}
      .rota-radar-off{background:rgba(255,106,43,.16) !important;color:#FF8A57 !important;border:1px solid rgba(255,106,43,.40) !important}
      .rota-radar-dot{width:6px !important;height:6px !important;border-radius:50% !important;display:inline-block !important}
      .rota-radar-ok .rota-radar-dot{background:#3B82F6 !important}
      .rota-radar-off .rota-radar-dot{background:#FF6A2B !important}
    `;
    (document.head || document.documentElement).appendChild(st);
  }

  function clearRadarBadges() {
    document.querySelectorAll('.rota-radar-badge').forEach(el => el.remove());
    document.querySelectorAll('[data-rota-scored]').forEach(el => el.removeAttribute('data-rota-scored'));
  }

  let radarTimer = null, radarBusy = false;
  function scheduleRadar(delay = 900) {
    clearTimeout(radarTimer);
    radarTimer = setTimeout(runRadarScan, delay);
  }

  async function runRadarScan() {
    if (!S.intent || S.explore || !S.radar) { clearRadarBadges(); return; }
    if (radarBusy) return;
    radarBusy = true;
    try {
      ensureRadarCss();
      const key = S.intent + '|' + (S.th || 0.3);
      const isWatch = location.pathname === '/watch';
      const selector = isWatch
        ? '#secondary ytd-compact-video-renderer, #secondary yt-lockup-view-model'
        : 'ytd-browse[page-subtype="home"] ytd-rich-item-renderer, ytd-video-renderer';
      const cards = Array.from(document.querySelectorAll(selector)).slice(0, 8);
      const pending = [];
      for (const card of cards) {
        if (card.getAttribute('data-rota-scored') === key) continue;
        const titleEl = card.querySelector('#video-title, h3 a, a.yt-lockup-metadata-view-model-wiz__title, a.yt-lockup-metadata-view-model__title');
        const title = titleEl ? (titleEl.textContent || titleEl.getAttribute('title') || '').trim() : '';
        if (!title || title.length < 3) continue;
        const mount = card.querySelector('#metadata, .yt-lockup-metadata-view-model-wiz__text-container, .yt-lockup-metadata-view-model__text-container, #meta') || titleEl.parentElement;
        if (!mount) continue;
        pending.push({ card, title, mount });
        if (pending.length >= 6) break;
      }
      if (!pending.length) return;

      const core = cleanIntent(S.intent);
      let vectors = null;
      if (model.state === 'ready') {
        const r = await ask({ type: 'embed', texts: [core, ...pending.map(p => p.title)] }, 20000);
        if (r && r.vectors && r.vectors.length === pending.length + 1) vectors = r.vectors;
      }
      const th = S.th || 0.3;
      pending.forEach((item, idx) => {
        const lex = similarity(S.intent, { title: item.title, desc: '', channel: '' });
        let score = lex;
        if (vectors) {
          const sem = scaleCos(dot(vectors[0], vectors[idx + 1]));
          score = Math.max(sem, lex);
        }
        const ok = score >= th;
        item.card.querySelectorAll('.rota-radar-badge').forEach(b => b.remove());
        const badge = document.createElement('span');
        badge.className = 'rota-radar-badge ' + (ok ? 'rota-radar-ok' : 'rota-radar-off');
        badge.innerHTML = `<span class="rota-radar-dot"></span><span>%${Math.round(score * 100)} ${ok ? 'Rotada' : 'Rota dışı'}</span>`;
        item.mount.appendChild(badge);
        item.card.setAttribute('data-rota-scored', key);
      });
    } catch (e) { }
    finally { radarBusy = false; }
  }

  // ---------- SVG ikonlar (tamamı keskin monochrome / marka SVG) ----------
  const LOGO_SVG = `<svg class="brand-ic" viewBox="0 0 28 28" fill="none" aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#13203A" stroke="rgba(96,165,250,.35)"/>
    <path d="M6.5 21.5L10 15.8L14.5 15L17.2 9.2L21.5 7.2" stroke="#3B82F6" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="6.5" cy="21.5" r="2" fill="#0B1220" stroke="#60A5FA" stroke-width="1.4"/>
    <circle cx="21.5" cy="7.2" r="2.6" fill="#60A5FA"/>
    <circle cx="17.2" cy="17.2" r="1.2" fill="#FF6A2B"/>
    <circle cx="20.8" cy="19" r="1.8" fill="#FF6A2B"/>
  </svg>`;

  const SHIELD_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>`;
  const CHART_IC = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/></svg>`;
  const RADAR_IC = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v3"/><path d="M12 12l5-5"/></svg>`;
  const FOCUS_IC = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg>`;

  // ---------- arayüz (YouTube stillerinden ayrık Shadow DOM) ----------
  const host = document.createElement('div');
  host.id = 'rota-root';
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
  <style>
    *{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI','Roboto',sans-serif}
    @keyframes rotaFade{from{opacity:0;transform:translateY(8px) scale(.985)}to{opacity:1;transform:translateY(0) scale(1)}}
    @keyframes rotaPulse{0%,100%{opacity:1}50%{opacity:.35}}

    .panel{
      pointer-events:auto;position:fixed;bottom:18px;width:348px;max-height:calc(100vh - 36px);overflow-y:auto;
      background:rgba(11,18,32,.93);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);
      color:#F1F5F9;border:1px solid rgba(148,163,184,.18);border-radius:18px;padding:14px 15px 14px;
      box-shadow:0 18px 46px rgba(0,0,0,.50),0 0 0 1px rgba(255,255,255,.04) inset;
      font-size:12.5px;animation:rotaFade .2s ease-out
    }
    .panel::-webkit-scrollbar{width:4px}
    .panel::-webkit-scrollbar-thumb{background:rgba(148,163,184,.25);border-radius:4px}
    .panel.left,.mini.left{left:16px;right:auto}
    .panel.right,.mini.right{right:16px;left:auto}

    .top{display:flex;align-items:center;justify-content:space-between;gap:8px}
    .brand{display:flex;align-items:center;gap:8px}
    .brand-ic{width:22px;height:22px;display:block;flex-shrink:0}
    .logo{font-size:15.5px;font-weight:800;letter-spacing:-.02em;color:#F8FAFC}
    .top-r{display:flex;align-items:center;gap:5px}

    .pill{border-radius:999px;padding:3px 9px;font-weight:700;font-size:11px;white-space:nowrap}
    .ok{background:rgba(59,130,246,.18);color:#93C5FD;border:1px solid rgba(59,130,246,.32)}
    .warn{background:rgba(245,158,11,.18);color:#FCD34D;border:1px solid rgba(245,158,11,.32)}
    .off{background:rgba(255,106,43,.22);color:#FF9E75;border:1px solid rgba(255,106,43,.45)}
    .exp{background:rgba(20,184,166,.18);color:#5EEAD4;border:1px solid rgba(20,184,166,.35)}

    .ic-btn{
      cursor:pointer;width:26px;height:26px;border-radius:8px;border:1px solid rgba(148,163,184,.2);
      background:rgba(30,41,59,.55);color:#CBD5E1;display:inline-flex;align-items:center;justify-content:center;
      font-size:12px;padding:0;transition:all .15s
    }
    .ic-btn:hover,.ic-btn.active{background:rgba(59,130,246,.24);border-color:rgba(96,165,250,.48);color:#F8FAFC}

    .intent{margin:9px 0 3px;font-size:14px;font-weight:700;line-height:1.3;color:#F8FAFC;word-break:break-word}
    .model-box{margin:3px 0 7px}
    .m-row{display:flex;align-items:center;gap:6px;font-size:11px;color:#94A3B8}
    .m-row b{color:#E2E8F0;font-weight:600}
    .dot{width:7px;height:7px;border-radius:50%;flex-shrink:0}
    .dot-ok{background:#22C55E;box-shadow:0 0 8px rgba(34,197,94,.65)}
    .dot-load{background:#3B82F6;animation:rotaPulse 1.1s infinite}
    .dot-warn{background:#F59E0B}
    .dot-off{background:#FF6A2B}
    .dot-exp{background:#14B8A6}
    .pbar{height:4px;background:rgba(148,163,184,.18);border-radius:999px;overflow:hidden;margin-top:5px}
    .pfill{height:100%;background:linear-gradient(90deg,#2563EB,#60A5FA);border-radius:999px;transition:width .35s ease}

    .chart-wrap{background:rgba(15,23,42,.65);border:1px solid rgba(148,163,184,.12);border-radius:12px;padding:6px 8px 4px;margin-bottom:6px}
    .chart-wrap svg{display:block;width:100%;height:74px}

    /* Canlı telemetri şeridi (sade tek satır: Eğim · Hedef · Süre) */
    .telem{
      display:flex;align-items:center;justify-content:space-between;gap:6px;
      padding:4px 8px;margin-bottom:7px;border-radius:9px;
      background:rgba(15,23,42,.55);border:1px solid rgba(148,163,184,.1);
      font-size:10.8px;color:#94A3B8
    }
    .telem b{color:#E2E8F0;font-weight:700}
    .telem .tv-up{color:#60A5FA}.telem .tv-dn{color:#FF8A57}.telem .tv-ok{color:#5EEAD4}

    .export-link{
      display:inline-flex;align-items:center;gap:5px;margin-top:8px;padding:0;border:none;background:transparent;
      color:#64748B;font-size:10.8px;font-weight:600;cursor:pointer;transition:color .15s
    }
    .export-link:hover{color:#5EEAD4;text-decoration:underline}

    /* Akıllı özellik anahtarları (Odak kalkanı · Öneri radarı) */
    .modes{display:flex;gap:6px;margin-bottom:7px}
    .m-tog{
      flex:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:5px;
      padding:6px 8px;border-radius:10px;font-size:11.3px;font-weight:700;
      background:rgba(30,41,59,.55);border:1px solid rgba(148,163,184,.2);color:#94A3B8;transition:all .15s
    }
    .m-tog:hover{border-color:rgba(148,163,184,.4);color:#E2E8F0}
    .m-tog.on{background:rgba(37,99,235,.22);border-color:rgba(96,165,250,.52);color:#93C5FD}
    .m-tog.on-teal{background:rgba(20,184,166,.18);border-color:rgba(94,234,212,.45);color:#5EEAD4}

    /* Kişisel eşik öneri bandı */
    .adapt{
      background:rgba(37,99,235,.14);border:1px solid rgba(96,165,250,.36);border-radius:11px;
      padding:8px 10px;margin-bottom:7px;font-size:11.3px;color:#DBEAFE;line-height:1.4
    }
    .adapt-acts{display:flex;gap:6px;margin-top:6px}

    ol{list-style:none;margin:0;padding:0;max-height:132px;overflow:auto}
    ol::-webkit-scrollbar{width:4px}
    ol::-webkit-scrollbar-thumb{background:rgba(148,163,184,.25);border-radius:4px}
    li{border-top:1px solid rgba(148,163,184,.12)}
    li:first-child{border-top:none}
    .v-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 4px;border-radius:7px;cursor:pointer;transition:background .12s}
    .v-row:hover{background:rgba(148,163,184,.1)}
    .v-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#E2E8F0;font-size:12px}
    .v-score{white-space:nowrap;font-weight:700;font-size:11.3px;padding:1.5px 6px;border-radius:6px}
    .v-ok{background:rgba(59,130,246,.16);color:#93C5FD}
    .v-off{background:rgba(255,106,43,.18);color:#FF9E75}
    .v-exp{background:rgba(20,184,166,.16);color:#5EEAD4}
    .v-detail{
      margin:0 2px 6px;padding:6px 8px;border-radius:8px;
      background:rgba(15,23,42,.85);border:1px solid rgba(148,163,184,.16);
      font-size:10.8px;color:#94A3B8;display:flex;flex-wrap:wrap;gap:5px 9px;line-height:1.35
    }
    .v-detail b{color:#E2E8F0;font-weight:600}
    .empty-msg{padding:7px 4px;color:#64748B;font-size:11.8px}

    .row{display:flex;gap:6px;margin-top:8px;align-items:center;flex-wrap:wrap}
    .btn{
      cursor:pointer;border-radius:10px;border:1px solid rgba(148,163,184,.22);
      background:rgba(30,41,59,.65);color:#E2E8F0;padding:5px 10px;font-size:11.4px;font-weight:600;transition:all .15s
    }
    .btn:hover{background:rgba(51,65,85,.85);border-color:rgba(148,163,184,.4);color:#fff}
    .btn-primary{background:#2563EB;border-color:#2563EB;color:#fff}
    .btn-primary:hover{background:#1D4ED8;border-color:#1D4ED8}
    .btn-sm{padding:4px 9px;font-size:11px;border-radius:8px}
    label.ctrl{display:inline-flex;align-items:center;gap:4px;font-size:11.3px;color:#94A3B8}
    select{background:#131C2E;color:#F1F5F9;border:1px solid rgba(148,163,184,.24);border-radius:8px;padding:3.5px 5px;font-size:11.3px;outline:none}

    .foot{
      margin-top:10px;padding-top:8px;border-top:1px solid rgba(148,163,184,.13);
      display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:10.6px;color:#94A3B8
    }
    .foot a{color:#5EEAD4;text-decoration:none;font-weight:700;white-space:nowrap}
    .foot a:hover{text-decoration:underline}

    /* Pilot & SAS-SV sekmeli çekmece */
    .tabs{display:flex;gap:5px;margin:4px 0 8px;background:rgba(15,23,42,.8);padding:3px;border-radius:10px;border:1px solid rgba(148,163,184,.12)}
    .tab{flex:1;cursor:pointer;padding:5px 8px;border-radius:8px;border:none;background:transparent;color:#94A3B8;font-size:11.5px;font-weight:700;transition:all .14s}
    .tab.active{background:#1E293B;color:#F8FAFC;box-shadow:0 1px 4px rgba(0,0,0,.3)}

    .pilot-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:6px 0}
    .pstat{background:rgba(15,23,42,.75);border:1px solid rgba(148,163,184,.14);border-radius:10px;padding:7px 9px}
    .pstat .pk{font-size:10.2px;color:#94A3B8;margin-bottom:2px}
    .pstat .pv{font-size:14.5px;font-weight:800;color:#F8FAFC}
    .pstat .ps{font-size:9.8px;color:#64748B;margin-top:1px}

    .self-q{background:rgba(15,23,42,.75);border:1px solid rgba(148,163,184,.16);border-radius:10px;padding:8px 9px;margin:6px 0}
    .self-q-t{font-size:11.3px;font-weight:700;color:#E2E8F0;margin-bottom:6px}
    .self-q-b{display:flex;gap:6px}
    .sq-btn{flex:1;cursor:pointer;padding:5px 8px;border-radius:8px;border:1px solid rgba(148,163,184,.22);background:rgba(30,41,59,.6);color:#CBD5E1;font-size:11.2px;font-weight:600}
    .sq-btn.sel-yes{background:rgba(255,106,43,.22);border-color:rgba(255,106,43,.55);color:#FFAE8A}
    .sq-btn.sel-no{background:rgba(37,99,235,.22);border-color:rgba(96,165,250,.55);color:#93C5FD}

    .kvkk-note{font-size:10.8px;color:#94A3B8;line-height:1.38;background:rgba(20,184,166,.08);border:1px solid rgba(20,184,166,.22);border-radius:9px;padding:6px 8px;margin:6px 0 8px}

    /* SAS-SV (TR) listesi */
    .sas-list{max-height:215px;overflow:auto;padding-right:3px;margin:4px 0 8px}
    .sas-list::-webkit-scrollbar{width:4px}
    .sas-list::-webkit-scrollbar-thumb{background:rgba(148,163,184,.25);border-radius:4px}
    .sas-item{padding:6px 0;border-top:1px solid rgba(148,163,184,.12)}
    .sas-item:first-child{border-top:none}
    .sas-q{font-size:11.1px;color:#E2E8F0;line-height:1.35;margin-bottom:5px}
    .sas-scale{display:grid;grid-template-columns:repeat(6,1fr);gap:4px}
    .sas-opt{
      cursor:pointer;padding:4px 0;border-radius:6px;border:1px solid rgba(148,163,184,.2);
      background:rgba(15,23,42,.7);color:#94A3B8;font-size:11px;font-weight:700;text-align:center
    }
    .sas-opt.sel{background:#2563EB;border-color:#60A5FA;color:#fff}
    .sas-res{padding:8px 10px;border-radius:10px;font-size:11.2px;line-height:1.4;margin-bottom:7px}
    .sas-low{background:rgba(37,99,235,.14);border:1px solid rgba(96,165,250,.32);color:#DBEAFE}
    .sas-hi{background:rgba(255,106,43,.14);border:1px solid rgba(255,106,43,.4);color:#FFEDD5}
    .sas-res a{color:#5EEAD4;font-weight:700;text-decoration:none}

    /* Küçültülmüş mini hap */
    .mini{
      pointer-events:auto;position:fixed;bottom:18px;display:inline-flex;align-items:center;gap:8px;
      background:rgba(11,18,32,.93);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);
      color:#F8FAFC;border:1px solid rgba(148,163,184,.22);border-radius:999px;padding:8px 14px;
      font-weight:700;font-size:13px;cursor:pointer;box-shadow:0 10px 28px rgba(0,0,0,.42);transition:transform .15s
    }
    .mini:hover{transform:translateY(-1px);border-color:rgba(96,165,250,.5)}
    .mini .m-sc{font-size:12px;padding:2px 7px;border-radius:999px;font-weight:700}

    /* Niyet penceresi */
    .veil{
      pointer-events:auto;position:fixed;inset:0;background:rgba(6,10,18,.68);
      backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);
      display:flex;align-items:center;justify-content:center;padding:16px
    }
    .card{
      background:rgba(14,21,37,.96);color:#F8FAFC;border:1px solid rgba(148,163,184,.2);
      border-radius:24px;padding:26px 26px 22px;width:min(484px,94vw);
      box-shadow:0 28px 70px rgba(0,0,0,.6),0 0 0 1px rgba(255,255,255,.04) inset;
      animation:rotaFade .22s ease-out
    }
    .card-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:14px}
    .priv-badge{
      display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:600;
      color:#5EEAD4;background:rgba(20,184,166,.12);border:1px solid rgba(20,184,166,.28);
      padding:4px 10px;border-radius:999px
    }
    .card h2{margin:0 0 6px;font-size:25px;font-weight:800;letter-spacing:-.025em;color:#F8FAFC}
    .card p{margin:0 0 15px;color:#94A3B8;font-size:13.5px;line-height:1.45}
    .card input{
      width:100%;font-size:16px;padding:13px 15px;color:#F8FAFC;
      background:#090F1D;border:1.5px solid rgba(59,130,246,.55);border-radius:14px;outline:none;transition:border-color .15s,box-shadow .15s
    }
    .card input:focus{border-color:#60A5FA;box-shadow:0 0 0 3px rgba(59,130,246,.22)}
    .card input::placeholder{color:#64748B}
    .chips{display:flex;flex-wrap:wrap;gap:6px;margin:13px 0 18px}
    .chip{
      cursor:pointer;border-radius:999px;padding:6px 12px;font-size:12.5px;font-weight:600;
      color:#CBD5E1;background:rgba(30,41,59,.75);border:1px solid rgba(148,163,184,.2);transition:all .14s
    }
    .chip:hover{background:rgba(59,130,246,.22);border-color:rgba(96,165,250,.48);color:#fff}
    .actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
    .go{cursor:pointer;border-radius:12px;background:#2563EB;border:1px solid #2563EB;color:#fff;font-size:14px;font-weight:700;padding:10px 18px;transition:background .15s}
    .go:hover{background:#1D4ED8}
    .explore-btn{cursor:pointer;border-radius:12px;background:rgba(20,184,166,.14);border:1px solid rgba(20,184,166,.35);color:#5EEAD4;font-size:13px;font-weight:700;padding:10px 14px;transition:all .15s}
    .explore-btn:hover{background:rgba(20,184,166,.24);color:#99F6E4}
    .skip{cursor:pointer;border-radius:12px;background:transparent;border:1px solid rgba(148,163,184,.2);color:#94A3B8;font-size:12.5px;font-weight:600;padding:10px 13px;margin-left:auto}
    .skip:hover{color:#E2E8F0;border-color:rgba(148,163,184,.4)}

    /* Sapma uyarısı kartı */
    .nudge{
      pointer-events:auto;position:fixed;top:68px;left:50%;transform:translateX(-50%);
      width:min(450px,93vw);background:rgba(11,18,32,.96);backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);
      color:#F8FAFC;border:1px solid rgba(255,106,43,.45);border-top:4px solid #FF6A2B;
      border-radius:20px;padding:20px 22px 18px;
      box-shadow:0 24px 64px rgba(0,0,0,.62);animation:rotaFade .22s ease-out
    }
    .nudge-hdr{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
    .nudge h3{margin:0;font-size:22px;font-weight:800;letter-spacing:-.02em;color:#F8FAFC}
    .nudge p{margin:0 0 10px;font-size:13.5px;color:#CBD5E1;line-height:1.45}
    .kind{display:inline-block;background:rgba(255,106,43,.16);border:1px solid rgba(255,106,43,.34);color:#FFAE8A;border-radius:999px;padding:4px 11px;font-size:12px;font-weight:700;margin-bottom:12px}
    .off-list{background:rgba(15,23,42,.75);border:1px solid rgba(148,163,184,.14);border-radius:12px;padding:7px 10px;margin-bottom:13px}
    .off-item{display:flex;justify-content:space-between;gap:8px;font-size:12px;padding:3px 0;color:#CBD5E1}
    .off-item span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .off-item b{color:#FF8A57;white-space:nowrap}
    .nudge-btns{display:flex;flex-direction:column;gap:8px}
    .nudge .back{cursor:pointer;width:100%;font-size:14px;font-weight:700;padding:11px;border-radius:12px;background:#2563EB;border:1px solid #2563EB;color:#fff;transition:background .15s}
    .nudge .back:hover{background:#1D4ED8}
    .nudge .cont{cursor:pointer;width:100%;font-size:13.5px;font-weight:600;padding:10px;border-radius:12px;background:rgba(30,41,59,.7);border:1px solid rgba(148,163,184,.25);color:#E2E8F0;transition:all .15s}
    .nudge .cont:hover{background:rgba(51,65,85,.85);color:#fff}
    .yedam-box{margin-top:11px;padding:9px 11px;border-radius:11px;background:rgba(20,184,166,.1);border:1px solid rgba(20,184,166,.28);font-size:11.5px;color:#CCFBF1;line-height:1.42}
    .yedam-box a{color:#5EEAD4;font-weight:700;text-decoration:none}
    .yedam-box a:hover{text-decoration:underline}
  </style>
  <div id="ui"></div>`;
  const ui = root.getElementById('ui');
  (document.body || document.documentElement).appendChild(host);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let showIntent = false, nudge = null, showPilot = false, pilotTab = 'pilot', expandedIdx = null;

  function trailingOff() {
    if (S.explore) return 0;
    let n = 0;
    for (let i = S.history.length - 1; i >= 0 && S.history[i].s < (S.th || 0.3); i--) n++;
    return n;
  }

  function computeSlope() {
    const h = S.history.slice(-3);
    if (h.length < 2) return { text: '—', cls: '' };
    const delta = h[h.length - 1].s - h[0].s;
    if (delta > 0.08) return { text: '↗ Yaklaşıyor', cls: 'tv-up' };
    if (delta < -0.08) return { text: '↘ Uzaklaşıyor', cls: 'tv-dn' };
    return { text: '→ Sabit', cls: '' };
  }

  function formatElapsed() {
    const start = (S.stats && S.stats.startedAt) || S.last || Date.now();
    const sec = Math.max(0, Math.floor((Date.now() - start) / 1000));
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function chart() {
    const h = S.history.slice(-12), W = 296, H = 74, L = 8, R = 28, T = 8, B = 8;
    const n = Math.max(6, h.length);
    const th = S.th || 0.3;
    const x = i => L + (W - L - R) * (i / (n - 1));
    const y = v => T + (H - T - B) * (1 - v);
    const thY = y(th);
    let g = `<defs>
      <linearGradient id="rotaGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#3B82F6" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="#3B82F6" stop-opacity="0.0"/>
      </linearGradient>
    </defs>`;
    if (!S.explore) {
      g += `<line x1="0" x2="${W - 24}" y1="${thY}" y2="${thY}" stroke="#FF6A2B" stroke-opacity="0.72" stroke-dasharray="4 4" stroke-width="1.2"/>`;
      g += `<text x="${W - 22}" y="${thY + 3}" fill="#FF8A57" font-size="9" font-weight="700">%${Math.round(th * 100)}</text>`;
    }
    if (h.length > 1) {
      const pts = h.map((p, i) => `${x(i).toFixed(1)},${y(p.s).toFixed(1)}`).join(' ');
      const area = `${x(0).toFixed(1)},${H - B} ${pts} ${x(h.length - 1).toFixed(1)},${H - B}`;
      g += `<polygon points="${area}" fill="url(#rotaGrad)"/>`;
      g += `<polyline points="${pts}" fill="none" stroke="${S.explore ? '#14B8A6' : '#60A5FA'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    h.forEach((p, i) => {
      const cx = x(i), cy = y(p.s);
      const col = S.explore ? '#14B8A6' : (p.s >= th ? '#3B82F6' : '#FF6A2B');
      if (i === h.length - 1) g += `<circle cx="${cx}" cy="${cy}" r="8" fill="${col}" fill-opacity="0.25"/>`;
      g += `<circle cx="${cx}" cy="${cy}" r="4.2" fill="${col}" stroke="#0B1220" stroke-width="1.4"/>`;
    });
    return `<div class="chart-wrap"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${g}</svg></div>`;
  }

  function sassvScore() {
    const arr = Array.isArray(S.sassv) ? S.sassv : [];
    const answered = arr.filter(x => typeof x === 'number');
    return { answered: answered.length, total: answered.reduce((a, b) => a + b, 0) };
  }

  function exportAnonymousPilotJson() {
    const st = S.stats || defaultStats();
    const totalChoices = (st.backClicks || 0) + (st.continueClicks || 0);
    const totalPreds = (st.modelPredictions || 0) + (st.fallbackPredictions || 0);
    const sas = sassvScore();
    const payload = {
      schema: 'rota-pilot-anonymous-v1.1',
      privacy_note: 'No video titles, channel names, or raw intention texts are included (KVKK Law No. 6698).',
      exported_at_iso: new Date().toISOString(),
      mode: S.explore ? 'explore' : 'guided',
      settings: {
        threshold: S.th || 0.3,
        alert_streak: S.need || 2,
        focus_shield_used: Boolean(S.focusShield),
        radar_used: Boolean(S.radar),
        threshold_adapted_by_feedback: Boolean(st.thresholdAdapted)
      },
      metrics: {
        session_duration_sec: Math.max(0, Math.floor((Date.now() - (st.startedAt || Date.now())) / 1000)),
        videos_watched: S.history.length,
        mean_match_score: S.history.length ? +(S.history.reduce((a, b) => a + b.s, 0) / S.history.length).toFixed(3) : null,
        ever_reached_intention: S.history.some(h => h.s >= REACH),
        alerts_in_session: st.alerts || 0,
        videos_before_first_alert: st.firstAlertVideoIdx,
        back_to_route_clicks: st.backClicks || 0,
        continue_on_purpose_clicks: st.continueClicks || 0,
        estimated_false_alarm_share: totalChoices ? +((st.continueClicks || 0) / totalChoices).toFixed(3) : null,
        self_reported_drift: st.selfReportDrift,
        turkish_sassv_total: sas.answered === 10 ? sas.total : null,
        model_load_state: model.state,
        model_prediction_share: totalPreds ? +((st.modelPredictions || 0) / totalPreds).toFixed(3) : null,
        mean_prediction_latency_ms: avgLatencyMs()
      },
      similarity_curve: S.history.map((h, idx) => ({
        step: idx + 1,
        score: +h.s.toFixed(3),
        cosine: h.cos != null ? +h.cos.toFixed(3) : null,
        engine: h.m,
        latency_ms: h.ms != null ? h.ms : null
      }))
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rota-pilot-anonim-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function pilotDrawerMarkup() {
    const st = S.stats || defaultStats();
    const tabsHtml = `<div class="tabs">
      <button class="tab ${pilotTab === 'pilot' ? 'active' : ''}" id="tab-pilot">Oturum Özeti</button>
      <button class="tab ${pilotTab === 'sassv' ? 'active' : ''}" id="tab-sassv">Farkındalık (SAS-SV)</button>
    </div>`;

    if (pilotTab === 'sassv') {
      const sas = sassvScore();
      const arr = Array.isArray(S.sassv) ? S.sassv : Array(10).fill(null);
      const resHtml = sas.answered === 10
        ? (sas.total >= 31
          ? `<div class="sas-res sas-hi"><b>Skor: ${sas.total} / 60</b> (Yüksek eşik ≥31). Bu bir tanı değildir; ücretsiz destek için Yeşilay <b>YEDAM (115)</b> · <a href="https://www.yedam.org.tr/" target="_blank" rel="noopener noreferrer">yedam.org.tr</a></div>`
          : `<div class="sas-res sas-low"><b>Skor: ${sas.total} / 60</b> (Düşük-orta düzey). Rota günlük niyet farkındalığını desteklemeye devam eder.</div>`)
        : `<div class="kvkk-note">Türkçe SAS-SV (Noyan vd., 2015) · <b>1</b> (Hiç) – <b>6</b> (Tamamen) · ${sas.answered}/10 yanıtlandı. Yalnızca cihazında saklanır.</div>`;

      return `${tabsHtml}${resHtml}
        <div class="sas-list">
          ${SASSV_ITEMS.map((q, qi) => `<div class="sas-item">
            <div class="sas-q">${qi + 1}. ${q}</div>
            <div class="sas-scale">
              ${[1, 2, 3, 4, 5, 6].map(v => `<button type="button" class="sas-opt ${arr[qi] === v ? 'sel' : ''}" data-qi="${qi}" data-val="${v}">${v}</button>`).join('')}
            </div>
          </div>`).join('')}
        </div>
        <div class="row">
          <button class="btn" id="reset-sassv">Sıfırla</button>
          <button class="btn btn-primary" id="close-pilot">Panele dön</button>
        </div>`;
    }

    const avgScore = S.history.length ? Math.round((S.history.reduce((a, b) => a + b.s, 0) / S.history.length) * 100) : null;
    const onCnt = S.history.filter(h => h.s >= (S.th || 0.3)).length;
    const offCnt = S.history.length - onCnt;
    const totalChoices = (st.backClicks || 0) + (st.continueClicks || 0);
    const faRate = totalChoices ? Math.round(((st.continueClicks || 0) / totalChoices) * 100) : null;
    const avgMs = avgLatencyMs();
    return `${tabsHtml}
      <div class="pilot-grid">
        <div class="pstat"><div class="pk">İzlenen · Ort. Uyum</div><div class="pv">${S.history.length} · ${avgScore != null ? '%' + avgScore : '—'}</div><div class="ps">${onCnt} rotada · ${offCnt} rota dışı</div></div>
        <div class="pstat"><div class="pk">Sapma Uyarısı</div><div class="pv">${st.alerts || 0}</div><div class="ps">İlk uyarı: ${st.firstAlertVideoIdx != null ? st.firstAlertVideoIdx + '. video' : 'yok'}</div></div>
        <div class="pstat"><div class="pk">Rotaya Dön / Devam</div><div class="pv">${st.backClicks || 0} / ${st.continueClicks || 0}</div><div class="ps">Bilinçli devam: ${faRate != null ? '%' + faRate : '—'}</div></div>
        <div class="pstat"><div class="pk">Yerel SBERT Hızı</div><div class="pv">${avgMs != null ? avgMs + ' ms' : '—'}</div><div class="ps">SBERT: ${st.modelPredictions || 0} · Yedek: ${st.fallbackPredictions || 0}</div></div>
      </div>
      <div class="self-q">
        <div class="self-q-t">Bu oturum nasıl geçti?</div>
        <div class="self-q-b">
          <button type="button" class="sq-btn ${st.selfReportDrift === 'no' ? 'sel-no' : ''}" id="sr-no">Rotadaydım</button>
          <button type="button" class="sq-btn ${st.selfReportDrift === 'yes' ? 'sel-yes' : ''}" id="sr-yes">Saptım</button>
        </div>
      </div>
      <div class="row">
        <button class="btn btn-primary" id="close-pilot">Panele dön</button>
      </div>
      <button type="button" class="export-link" id="export-pilot" title="KVKK (6698) uyumlu: video başlığı ve niyet metni içermez">${SHIELD_SVG}<span>Araştırma pilotu için anonim veriyi indir (JSON · başlıksız)</span></button>`;
  }

  function render() {
    syncFocusShield();
    let html = '';
    const sideCls = S.side === 'right' ? 'right' : 'left';
    const hasActive = Boolean(S.intent || S.explore);

    if (hasActive) {
      const off = trailingOff();
      const lastVid = S.history[S.history.length - 1];
      if (S.collapsed) {
        const dotCls = S.explore ? 'dot-exp' : nudge ? 'dot-off' : off > 0 ? 'dot-warn' : 'dot-ok';
        const scoreTag = S.explore
          ? `<span class="m-sc v-exp">Keşif</span>`
          : lastVid
            ? `<span class="m-sc ${lastVid.s >= (S.th || 0.3) ? 'v-ok' : 'v-off'}">%${Math.round(lastVid.s * 100)}</span>`
            : '';
        html += `<div class="mini ${sideCls}" id="expand" title="Aç (Alt+R)"><span class="dot ${dotCls}"></span><span>Rota</span>${scoreTag}</div>`;
      } else {
        const st = S.explore
          ? ['exp', 'Keşif modu']
          : nudge ? ['off', 'Rotadan çıktın']
          : off > 0 ? ['warn', 'Uzaklaşıyor']
          : ['ok', 'Rotada'];

        const slope = computeSlope();
        const reached = S.history.some(h => h.s >= REACH);
        const canAdapt = !S.explore && !S.adaptiveDismissed && S.stats && (S.stats.continueClicks || 0) >= 2 && (S.th || 0.3) > 0.2;
        const nextTh = Math.max(0.2, Math.round(((S.th || 0.3) - 0.1) * 10) / 10);

        const recent = S.history.slice(-4).reverse();
        const listHtml = recent.map((h, i) => {
          const isOpen = expandedIdx === i;
          const scCls = S.explore ? 'v-exp' : (h.s >= (S.th || 0.3) ? 'v-ok' : 'v-off');
          const tip = h.title + (h.sem != null ? ` · SBERT %${Math.round(h.sem * 100)} (cos ${h.cos.toFixed(2)})` : '') + ` · kelime %${Math.round((h.lex || 0) * 100)}`;
          return `<li>
            <div class="v-row" data-vidx="${i}" title="${esc(tip)}">
              <span class="v-title">${esc(h.title)}</span>
              <span class="v-score ${scCls}">${S.explore ? 'Keşif' : '%' + Math.round(h.s * 100)}</span>
            </div>
            ${isOpen ? `<div class="v-detail">
              <span>SBERT: <b>${h.sem != null ? '%' + Math.round(h.sem * 100) + ' (cos ' + h.cos.toFixed(2) + ')' : 'yedek'}</b></span>
              <span>Kelime: <b>%${Math.round((h.lex || 0) * 100)}</b></span>
              ${h.ms != null ? `<span><b>${h.ms} ms</b></span>` : ''}
            </div>` : ''}
          </li>`;
        }).join('') || `<li class="empty-msg">${S.explore ? 'Serbest keşif aktif — uyarılar kapalı.' : 'Niyetine uygun bir video açarak başla.'}</li>`;

        html += `<div class="panel ${sideCls}">
          <div class="top">
            <div class="brand">${LOGO_SVG}<span class="logo">Rota</span></div>
            <div class="top-r">
              <span class="pill ${st[0]}">${st[1]}</span>
              <button class="ic-btn ${showPilot ? 'active' : ''}" id="toggle-pilot" title="Oturum özeti ve farkındalık">${CHART_IC}</button>
              <button class="ic-btn" id="flip-side" title="Paneli sağ/sol köşeye taşı">⇄</button>
              <button class="ic-btn" id="hide" title="Küçült (Alt+R)">—</button>
            </div>
          </div>
          <div class="intent">${S.explore ? 'Serbest Keşif' : '“' + esc(S.intent) + '”'}</div>
          <div class="model-box">${modelStatusMarkup()}</div>
          ${showPilot ? pilotDrawerMarkup() : `
            ${chart()}
            ${S.explore ? '' : `
              <div class="telem">
                <span>${S.history.length >= 2 ? `Eğim: <b class="${slope.cls}">${slope.text}</b>` : `Durum: <b>Hazır</b>`}</span>
                <span>Hedef: <b class="${reached ? 'tv-ok' : ''}">${reached ? '✓ Ulaşıldı' : 'Bekleniyor'}</b></span>
                <b class="rt-elapsed">${formatElapsed()}</b>
              </div>
              <div class="modes">
                <button type="button" class="m-tog ${S.radar ? 'on' : ''}" id="toggle-radar" title="Önerilen videoları tıklamadan önce yerel SBERT ile puanla">${RADAR_IC}<span>Öneri radarı</span></button>
                <button type="button" class="m-tog ${S.focusShield ? 'on-teal' : ''}" id="toggle-focus" title="SwitchTube odak kalkanı: öneri akışını yumuşakça bulanıklaştır">${FOCUS_IC}<span>Odak kalkanı</span></button>
              </div>
            `}
            ${canAdapt ? `<div class="adapt">
              <b>${S.stats.continueClicks} kez bilinçli devam ettin</b> — %${Math.round((S.th || 0.3) * 100)} eşiği sıkı olabilir. Eşiği <b>%${Math.round(nextTh * 100)}</b> yapalım mı?
              <div class="adapt-acts">
                <button type="button" class="btn btn-primary btn-sm" id="adapt-yes">Uygula (%${Math.round(nextTh * 100)})</button>
                <button type="button" class="btn btn-sm" id="adapt-no">Kalsın</button>
              </div>
            </div>` : ''}
            <ol>${listHtml}</ol>
            <div class="row">
              <button class="btn" id="new">${S.explore ? 'Niyet belirle' : 'Yeni niyet'}</button>
              ${S.explore ? '' : `
                <label class="ctrl">Eşik:<select id="th">${[0.2, 0.3, 0.4].map(k => `<option value="${k}" ${(S.th || 0.3) === k ? 'selected' : ''}>%${k * 100}</option>`).join('')}</select></label>
                <label class="ctrl">Uyar:<select id="need">${[2, 3, 4].map(k => `<option value="${k}" ${S.need === k ? 'selected' : ''}>${k} video</option>`).join('')}</select></label>
              `}
            </div>
          `}
          <div class="foot">
            <span>Tanı aracı değildir</span>
            <a href="https://www.yedam.org.tr/" target="_blank" rel="noopener noreferrer">Yeşilay YEDAM · 115</a>
          </div>
        </div>`;
      }
    }

    if (showIntent) {
      const chips = ['elektronik projeleri', 'mercimek çorbası tarifi', 'türev konu anlatımı', 'günün haberleri', 'derbi maç özeti'];
      html += `<div class="veil"><form class="card" id="f">
        <div class="card-top">
          <div class="brand">${LOGO_SVG}<span class="logo">Rota</span></div>
          <span class="priv-badge">${SHIELD_SVG}<span>%100 Cihaz İçi · Gizli</span></span>
        </div>
        <h2>Bugün ne için buradasın?</h2>
        <p>Bir cümle yeterli. Rota izlediklerini niyetinle anlamca kıyaslar; verilerin cihazından çıkmaz.</p>
        <input id="in" placeholder="ör. elektronik projeleri veya mercimek çorbası tarifi" autocomplete="off" value="${esc(S.intent)}">
        <div class="chips">${chips.map(c => `<button type="button" class="chip">${c}</button>`).join('')}</div>
        <div class="actions">
          <button class="go" type="submit">Rotayı Başlat</button>
          <button class="explore-btn" type="button" id="explore">Keşif modu</button>
          <button class="skip" type="button" id="skip">Şimdi değil</button>
        </div>
      </form></div>`;
    }

    if (nudge) {
      const recentOff = S.history.slice(-nudge.n);
      const showYedamSupport = (S.stats && S.stats.alerts >= 2);
      html += `<div class="nudge">
        <div class="nudge-hdr">
          <div class="brand">${LOGO_SVG}<h3>Rotadan çıktın</h3></div>
          <span class="pill off">${nudge.n} video dışı</span>
        </div>
        <p>“<b>${esc(S.intent)}</b>” için gelmiştin. Son ${nudge.n} video başka konularda.</p>
        <div class="kind">${nudge.kind === 'reach' ? 'Ulaşıp kayma · amacına ulaştın, sonra öneriler seni sürükledi' : 'Hiç ulaşamama · aradığın içeriğe henüz varmadın'}</div>
        <div class="off-list">
          ${recentOff.map(h => `<div class="off-item"><span>${esc(h.title)}</span><b>%${Math.round(h.s * 100)}</b></div>`).join('')}
        </div>
        <div class="nudge-btns">
          <button class="back" id="back">Rotaya dön</button>
          <button class="cont" id="cont">Bilinçli devam (5 video sessize al)</button>
        </div>
        ${showYedamSupport ? `<div class="yedam-box">Tekrarlayan sapmalar fark ediyorsan ücretsiz destek alabilirsin: Yeşilay <b>YEDAM (115)</b> · <a href="https://www.yedam.org.tr/" target="_blank" rel="noopener noreferrer">yedam.org.tr</a></div>` : ''}
      </div>`;
    }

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
    if ($('hide')) $('hide').onclick = () => { S.collapsed = true; showPilot = false; save(); render(); };
    if ($('flip-side')) $('flip-side').onclick = () => { S.side = S.side === 'right' ? 'left' : 'right'; save(); render(); };
    if ($('toggle-pilot')) $('toggle-pilot').onclick = () => { showPilot = !showPilot; render(); };
    if ($('close-pilot')) $('close-pilot').onclick = () => { showPilot = false; render(); };
    if ($('tab-pilot')) $('tab-pilot').onclick = () => { pilotTab = 'pilot'; render(); };
    if ($('tab-sassv')) $('tab-sassv').onclick = () => { pilotTab = 'sassv'; render(); };
    if ($('export-pilot')) $('export-pilot').onclick = () => exportAnonymousPilotJson();
    if ($('sr-yes')) $('sr-yes').onclick = () => { S.stats.selfReportDrift = 'yes'; save(); render(); };
    if ($('sr-no')) $('sr-no').onclick = () => { S.stats.selfReportDrift = 'no'; save(); render(); };
    if ($('reset-sassv')) $('reset-sassv').onclick = () => { S.sassv = Array(10).fill(null); save(); render(); };

    if ($('toggle-radar')) $('toggle-radar').onclick = () => {
      S.radar = !S.radar;
      save(); render();
      if (S.radar) scheduleRadar(150); else clearRadarBadges();
    };
    if ($('toggle-focus')) $('toggle-focus').onclick = () => {
      S.focusShield = !S.focusShield;
      save(); render();
    };
    if ($('adapt-yes')) $('adapt-yes').onclick = () => {
      S.th = Math.max(0.2, Math.round(((S.th || 0.3) - 0.1) * 10) / 10);
      S.stats.thresholdAdapted = true;
      S.adaptiveDismissed = true;
      save(); render();
      if (S.radar) { clearRadarBadges(); scheduleRadar(150); }
    };
    if ($('adapt-no')) $('adapt-no').onclick = () => {
      S.adaptiveDismissed = true;
      save(); render();
    };

    if ($('new')) $('new').onclick = () => { showIntent = true; showPilot = false; render(); };
    if ($('need')) $('need').onchange = e => { S.need = +e.target.value; save(); };
    if ($('th')) $('th').onchange = e => {
      S.th = +e.target.value; save(); render();
      if (S.radar) { clearRadarBadges(); scheduleRadar(150); }
    };

    root.querySelectorAll('.v-row').forEach(row => {
      row.onclick = () => {
        const idx = +row.getAttribute('data-vidx');
        expandedIdx = expandedIdx === idx ? null : idx;
        render();
      };
    });
    root.querySelectorAll('.sas-opt').forEach(btn => {
      btn.onclick = () => {
        const qi = +btn.getAttribute('data-qi');
        const val = +btn.getAttribute('data-val');
        if (!Array.isArray(S.sassv) || S.sassv.length !== 10) S.sassv = Array(10).fill(null);
        S.sassv[qi] = val;
        save(); render();
      };
    });

    if ($('f')) {
      const input = $('in');
      if (!typed) setTimeout(() => input.focus(), 50);
      root.querySelectorAll('.chip').forEach(b => b.onclick = () => { input.value = b.textContent; input.focus(); });
      $('f').onsubmit = e => { e.preventDefault(); startSession(input.value.trim(), false); };
      $('explore').onclick = () => startSession('', true);
      $('skip').onclick = () => {
        try { sessionStorage.setItem('rota_tab_active', '1'); } catch (e) { }
        showIntent = false; S.last = Date.now(); save(); render();
      };
      input.addEventListener('keydown', e => {
        if (e.key === 'Escape') { showIntent = false; render(); return; }
        e.stopPropagation();
      }, true);
      input.addEventListener('keyup', e => e.stopPropagation(), true);
      input.addEventListener('keypress', e => e.stopPropagation(), true);
    }
    if ($('back')) $('back').onclick = () => {
      S.stats = S.stats || defaultStats();
      S.stats.backClicks = (S.stats.backClicks || 0) + 1;
      nudge = null; S.snoozeUntil = S.history.length; save();
      location.href = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(S.intent);
    };
    if ($('cont')) $('cont').onclick = () => {
      S.stats = S.stats || defaultStats();
      S.stats.continueClicks = (S.stats.continueClicks || 0) + 1;
      nudge = null; S.snoozeUntil = S.history.length + 5; save(); render();
      const vids = Array.from(document.querySelectorAll('video'));
      const active = vids.find(v => v.offsetWidth > 0 && v.offsetHeight > 0 && v.readyState >= 2) || vids[0];
      if (active) active.play().catch(() => { });
    };
  }

  function startSession(text, isExplore) {
    if (!isExplore && !text) return;
    S = {
      ...S,
      intent: isExplore ? '' : text,
      explore: Boolean(isExplore),
      history: [],
      snoozeUntil: 0,
      last: Date.now(),
      collapsed: false,
      adaptiveDismissed: false,
      stats: defaultStats()
    };
    showIntent = false; nudge = null; showPilot = false; expandedIdx = null; lastId = null;
    try { sessionStorage.setItem('rota_tab_active', '1'); } catch (e) { }
    clearRadarBadges();
    save(); render();
    handleUrl(true);
    if (!isExplore && S.radar) scheduleRadar(500);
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
    if (!S.intent && !S.explore) return;
    lastTitle = v.title;
    S.stats = S.stats || defaultStats();

    if (S.explore) {
      S.history.push({ id: v.id, title: v.title, s: 1, sem: null, cos: null, lex: 1, m: 'explore', ms: null });
      S.last = Date.now();
      expandedIdx = null;
      save(); render();
      return;
    }

    const lex = similarity(S.intent, v);
    const sem = await semantic(S.intent, v);
    const s = sem ? Math.max(sem.s, lex) : lex;
    if (sem) S.stats.modelPredictions = (S.stats.modelPredictions || 0) + 1;
    else S.stats.fallbackPredictions = (S.stats.fallbackPredictions || 0) + 1;

    S.history.push({
      id: v.id,
      title: v.title,
      s,
      sem: sem ? sem.s : null,
      cos: sem ? sem.cos : null,
      lex,
      m: sem ? 'model' : 'kelime',
      ms: sem ? sem.ms : null
    });
    S.last = Date.now();
    expandedIdx = null;

    const off = trailingOff();
    if (!nudge && off >= S.need && S.history.length >= S.snoozeUntil + off) {
      S.stats.alerts = (S.stats.alerts || 0) + 1;
      if (S.stats.firstAlertVideoIdx == null) S.stats.firstAlertVideoIdx = S.history.length;
      nudge = { n: off, kind: S.history.some(h => h.s >= REACH) ? 'reach' : 'never' };
      document.querySelectorAll('video').forEach(vid => { try { if (!vid.paused) vid.pause(); } catch (e) { } });
    }
    save(); render();
    if (S.radar) scheduleRadar(700);
  }

  function handleUrl(force) {
    const id = videoId();
    if (S.radar && S.intent && !S.explore) scheduleRadar(1100);
    if (!id || (!force && id === lastId)) return;
    lastId = id;
    if ((S.intent || S.explore) && !showIntent) readMeta(id, 0);
  }

  // Canlı oturum süresi güncellemesi (panelin geri kalanını yeniden çizmeden)
  setInterval(() => {
    const el = root.querySelector('.rt-elapsed');
    if (el) el.textContent = formatElapsed();
  }, 1000);

  // Kısayol: Alt+R ile paneli küçült / aç
  document.addEventListener('keydown', e => {
    if (e.altKey && (e.key === 'r' || e.key === 'R')) {
      if (S.intent || S.explore) {
        e.preventDefault();
        S.collapsed = !S.collapsed;
        save(); render();
      }
    }
  });

  // YouTube SPA gezinme takibi
  document.addEventListener('yt-navigate-finish', () => handleUrl(false));
  let href = location.href;
  setInterval(() => { if (location.href !== href) { href = location.href; handleUrl(false); } }, 700);
  // Öneri listesi dinamik yüklendiğinde radarı tazele
  setInterval(() => { if (S.radar && S.intent && !S.explore && model.state === 'ready') runRadarScan(); }, 4500);

  // ---------- başlangıç ----------
  load().then(saved => {
    if (saved) S = { ...S, ...saved, stats: { ...defaultStats(), ...(saved.stats || {}) } };
    if (!Array.isArray(S.sassv) || S.sassv.length !== 10) S.sassv = Array(10).fill(null);

    // YouTube kapatılıp yeniden açıldığında veya başka siteden dönüldüğünde taze niyet sor;
    // aynı sekmede video/arama/F5 gezinmesinde oturumu kesintisiz koru.
    let tabHasSession = false;
    try { tabHasSession = sessionStorage.getItem('rota_tab_active') === '1'; } catch (e) { }
    const navEntry = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    const navType = navEntry ? navEntry.type : '';
    const sameOriginRef = (document.referrer || '').startsWith(location.origin);
    const isFreshVisit = !tabHasSession || (navType === 'navigate' && !sameOriginRef);

    if (isFreshVisit || (!S.intent && !S.explore) || Date.now() - (S.last || 0) > SESSION_GAP) {
      S.intent = '';
      S.history = [];
      S.snoozeUntil = 0;
      S.explore = false;
      S.collapsed = false;
      S.adaptiveDismissed = false;
      S.stats = defaultStats();
      showIntent = true;
      save();
    } else {
      const h = S.history[S.history.length - 1];
      if (h && h.id === videoId()) { lastId = h.id; lastTitle = h.title; }
    }
    render();
    handleUrl(false);
    pollModel();
  });
})();
