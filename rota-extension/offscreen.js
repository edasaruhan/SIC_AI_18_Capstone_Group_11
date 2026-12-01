// Rota dil modeli: paraphrase-multilingual-MiniLM-L12-v2 (Sentence-BERT, 50+ dil, Türkçe dahil).
// Model bir kez Hugging Face'ten indirilir, sonra tarayıcı önbelleğinden açılır. Metinler bilgisayardan çıkmaz.
import { pipeline, env } from './lib/transformers.min.js';

const MODEL = 'Xenova/paraphrase-multilingual-MiniLM-L12-v2';
env.allowLocalModels = false;
env.useBrowserCache = true;
env.backends.onnx.wasm.wasmPaths = chrome.runtime.getURL('lib/');
env.backends.onnx.wasm.numThreads = 1;

let extractor = null, loading = null;
let status = { state: 'idle', progress: 0 };
const files = {};
const cache = new Map();

function load() {
  if (extractor) return Promise.resolve(extractor);
  if (!loading) {
    status = { state: 'loading', progress: 0 };
    loading = pipeline('feature-extraction', MODEL, {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: p => {
        if (p && p.status === 'progress' && p.file && p.total) {
          files[p.file] = [p.loaded, p.total];
          const v = Object.values(files);
          status.progress = v.reduce((a, x) => a + x[0], 0) / v.reduce((a, x) => a + x[1], 0);
        }
      }
    }).then(e => {
      extractor = e;
      status = { state: 'ready', progress: 1 };
      return e;
    }).catch(err => {
      status = { state: 'error', error: String(err && err.message || err) };
      loading = null;
      throw err;
    });
  }
  return loading;
}

async function embed(texts) {
  const t0 = performance.now();
  const ex = await load();
  const out = [];
  for (const t of texts) {
    if (!cache.has(t)) {
      const r = await ex(t, { pooling: 'mean', normalize: true }); // cümle vektörü (384 boyut)
      cache.set(t, Array.from(r.data));
    }
    out.push(cache.get(t));
  }
  return { vectors: out, ms: Math.round(performance.now() - t0) };
}

chrome.runtime.onMessage.addListener((msg, _sender, send) => {
  if (!msg || msg.target !== 'offscreen') return;
  if (msg.type === 'status') { send(status); return; }
  if (msg.type === 'warmup') { load().catch(() => { }); send(status); return; }
  if (msg.type === 'embed') {
    embed(msg.texts).then(res => send(res)).catch(e => send({ error: String(e && e.message || e) }));
    return true;
  }
});
