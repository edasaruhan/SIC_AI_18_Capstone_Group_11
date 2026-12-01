# Rota

**Rota notices when you drift away from the reason you opened YouTube, and offers you a way back.**

Screen-time tools count minutes, but two hours of focused study and two hours of aimless scrolling are not the same thing. Rota measures something different: how far each video you watch is from your stated intention. When you open YouTube, Rota asks *"What are you here for?"* (*"Bugün ne için buradasın?"*). It then compares every video you watch with that intention using a multilingual Sentence-BERT model running entirely inside your browser. If you drift, it pauses the video and lets you choose: return to your route (*Rotaya dön*), or continue on purpose (*Bilinçli devam*).

Rota is built by **Group 11** (**Özgür Katıkol**, **Asya Güney**, **Deniz Baran Karagöz**) for the **Samsung Innovation Campus × Yeşilay** Digital Addiction Capstone Project (Instructor: **Eda Nur Saruhan**), targeting university students in Türkiye (18+).

---

## Repository Contents

### Capstone Deliverables (`assignments/`)

All deliverables are provided in **PDF format** for instant in-browser viewing on GitHub:

| # | Deliverable | Pages | File |
| --- | --- | --- | --- |
| 1 | Concept Note & Implementation Plan | 8 pp. | [Rota - Concept Note and Implementation Plan.pdf](assignments/Rota%20-%20Concept%20Note%20and%20Implementation%20Plan.pdf) |
| 2 | Literature, Data & Technology Review | 12 pp. | [Rota - Literature, Data & Technology Review.pdf](assignments/Rota%20-%20Literature,%20Data%20&%20Technology%20Review.pdf) |
| 3 | Data Preparation, Feature Engineering & Model Exploration | 7 pp. | [Rota - Data Preparation, Feature Engineering & Model Exploration.pdf](assignments/Rota%20-%20Data%20Preparation,%20Feature%20Engineering%20&%20Model%20Exploration.pdf) |
| 4 | Model Refinement & Test Submission | 7 pp. | [Rota - Model Refinement and Test Submission.pdf](assignments/Rota%20-%20Model%20Refinement%20and%20Test%20Submission.pdf) |
| 5 | Deployment Documentation | 5 pp. | [Rota - Deployment.pdf](assignments/Rota%20-%20Deployment.pdf) |
| 6 | Final Capstone Presentation | 10 slides | [Rota - Capstone Sunumu.pdf](assignments/Rota%20-%20Capstone%20Sunumu.pdf) |

### Presentation & Live Demo Video (`Rota - Capstone Sunum ve Demo/`)

Watch the full 10-slide presentation and live YouTube demonstration of **Rota v2.2.2** (`06:30`, `1920×1080 Full HD`):

- [Rota - Capstone Sunum ve Demo.mp4](Rota%20-%20Capstone%20Sunum%20ve%20Demo/Rota%20-%20Capstone%20Sunum%20ve%20Demo.mp4)

### Deployed Prototype (`rota-extension/`)

The Chrome / Opera extension (**Rota v2.2.2**, Manifest V3) running `Xenova/paraphrase-multilingual-MiniLM-L12-v2` (8-bit quantized ONNX via Transformers.js + ONNX Runtime Web) locally in the browser lives in [`rota-extension/`](rota-extension/). See [`rota-extension/README.md`](rota-extension/README.md) and [`rota-extension/KURULUM.txt`](rota-extension/KURULUM.txt) for full installation and demo instructions.

---

## Quick Installation (Chrome / Opera)

1. Clone or download this repository.
2. Open `chrome://extensions` (or `opera://extensions`).
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `rota-extension/` folder.
5. Open or reload `youtube.com` and enter your intention. Wait for the one-time ~120 MB language model download to reach **"SBERT hazır"**.

---

## Key Research & Modelling Highlights

- **LSApp Empirical Finding (292 users, 76,245 sessions):** 26.1% of sessions that start in a task app drift into a social/video feed, and drifted sessions last ~8× longer (median 6.9 min vs. 0.8 min).
- **Offline Drift-Risk Model (36,602 sessions, 285 users; 57 unseen test users):** Soft-voting ensemble (Logistic Regression + Random Forest + tuned `HistGradientBoostingClassifier`, 8 features, `StratifiedGroupKFold`) achieved **0.769 test ROC AUC**, reduced false alarms by **14%** (768 vs. 894), and improved probability calibration via `IsotonicRegression` (Brier score **0.157 → 0.138**).
- **Privacy by Design:** Zero backend server, zero telemetry. All intentions, video titles, and 384-dimensional embeddings remain strictly on the user's device. Rota is a self-awareness tool, not a clinical diagnosis; in Türkiye, Yeşilay's **YEDAM (115)** offers free counselling for technology addiction.

---

Group 11 · Samsung Innovation Campus × Yeşilay · Digital Addiction Capstone, 2026
