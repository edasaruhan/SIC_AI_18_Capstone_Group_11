# Rota (Chrome / Opera Extension — v2.2.2)

**Rota notices when you drift away from the reason you opened YouTube, and offers you a way back.**

Built by **Group 11** (**Özgür Katıkol**, **Asya Güney**, **Deniz Baran Karagöz**) for the **Samsung Innovation Campus × Yeşilay** Digital Addiction Capstone Project.

## Features

- **Intention Prompt & Explore Mode.** A one-line prompt whenever you open a fresh YouTube visit (resets cleanly when closing and reopening YouTube while staying uninterrupted within an active tab), quick-pick chips, and an explicit *Keşif modu* (Explore mode, inspired by Lukoff et al., 2023) that turns drift alerts off for legitimate open browsing.
- **On-Device Semantic Matching (SBERT).** Runs `Xenova/paraphrase-multilingual-MiniLM-L12-v2` (8-bit quantized ONNX, 50 languages including Turkish) locally via Transformers.js 3.7.6 and ONNX Runtime Web (WebAssembly) inside a Manifest V3 offscreen document — zero cloud calls, zero raw titles leave the computer.
- **Live Recommendation Radar (*Öneri radarı*).** Scores recommended YouTube videos in the sidebar before you click them (`%92 Rotada` / `%8 Rota dışı`), toggleable on/off.
- **Optional SwitchTube Focus Shield (*Odak kalkanı*).** Gently blurs distracting recommendation feeds and Shorts shelves (unblurring smoothly on hover — never coercive).
- **Live Telemetry & Explainability.** Displays route chart, similarity slope (*Eğim*), target reach (`≥60%`), elapsed session time, and per-prediction latency (`ms`). Click any video in the list to inspect SBERT score, raw cosine, keyword fallback score, and latency.
- **Drift Alert & Adaptive Threshold.** Distinguishes *never reached* (*Hiç ulaşamama*) from *reached, then drifted* (*Ulaşıp kayma*), pauses playback reliably on both regular videos and Shorts, offers *Rotaya dön* or *Bilinçli devam* (silences 5 videos), and suggests relaxing the threshold after repeated intentional overrides.
- **Session Summary, Optional Turkish SAS-SV & YEDAM 115.** Includes a clean *Oturum Özeti* drawer, optional local 10-item Turkish SAS-SV self-awareness check (Noyan et al., 2015), anonymous zero-title JSON pilot export (KVKK Law No. 6698), and direct referral to Yeşilay's **YEDAM (115)**.
- **Toolbar Popup & Shortcut.** Click the Rota toolbar icon for quick session status; press **`Alt+R`** on YouTube to collapse/expand the panel.

## Installation

1. Open `chrome://extensions` (or `opera://extensions`).
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select this `rota-extension/` folder.
4. Open or reload `youtube.com` and enter your intention. Wait for the one-time ~120 MB language model download to reach **"SBERT hazır"**.

## Project Structure

```text
manifest.json      Chrome Extension Manifest V3 (with toolbar action & icons)
content.js         YouTube Shadow DOM UI, SBERT scoring, Radar, Focus Shield & alerts
background.js      Service worker: manages offscreen host & internal message bus
offscreen.html     Hidden extension page hosting the WebAssembly runtime
offscreen.js       Loads 8-bit ONNX SBERT and returns 384-dim embeddings + latency (ms)
popup.html/js      Toolbar popover showing active session status & quick launch
icons/             Rota 16px, 48px, 128px extension icons
lib/               Bundled Transformers.js 3.7.6 & ONNX Runtime Web (WASM)
```

---

Group 11 · Samsung Innovation Campus × Yeşilay · Digital Addiction Capstone, 2026
