# Rota

**Rota notices when you drift away from the reason you opened YouTube, and offers you a way back.**

Screen-time tools count minutes, but two hours of focused study and two hours of aimless scrolling are not the same thing. Rota measures something different: how far each video you watch is from your stated intention. When you open YouTube, Rota asks *"What are you here for?"*. It then compares every video you watch with that intention, using a multilingual language model that runs entirely in your browser. If you drift, it pauses the video and lets you choose: go back to your route, or continue on purpose.

Rota is a Chrome extension built by Group 11 for the Innovation Campus capstone project on digital addiction. It targets university students.

## Features

- **Intention prompt.** A one-line question when a YouTube session starts, with quick-pick suggestions.
- **Live intention match.** Each video gets a 0–100% match score against your intention, shown as a route chart in a small on-page panel.
- **Semantic, multilingual matching.** A Sentence-BERT model compares meaning, not just words, so a Turkish intention such as *"elektronik projeleri"* matches English titles such as *"Basic Electronics For Beginners"*.
- **Drift alert with two drift types.**
  - *Never reached:* you never got to the content you came for.
  - *Reached, then drifted:* you found it, then recommendations pulled you away.
- **Your choice, not a ban.** *Back to route* searches YouTube for your intention. *Continue on purpose* silences alerts for the next 5 videos.
- **Private by design.** The model runs locally. No titles, intentions or history ever leave your computer.

## How it works

```
intention + video title/description
        │
        ▼
multilingual Sentence-BERT (in the browser)  ──►  384-dimensional sentence vectors
        │
        ▼
cosine similarity  ──►  match score (0–100%)
        │
        ▼
drift rule (N off-route videos in a row)  ──►  alert
```

1. **Text extraction.** When a video opens (watch pages and Shorts), the content script reads its title, channel name and the first 200 characters of its description from the page.
2. **Cleaning the intention.** Generic words such as *video*, *videosu*, *izlemek* and *için* are removed, so *"Elektronik videosu"* is compared as *"Elektronik"*.
3. **Embedding.** The model `Xenova/paraphrase-multilingual-MiniLM-L12-v2` (an 8-bit ONNX version of `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`, 50 languages including Turkish) turns the intention and the video text into normalized 384-dimensional vectors. It is run with Transformers.js and ONNX Runtime Web (WebAssembly) inside an offscreen extension page.
4. **Similarity.** Two cosine similarities are computed: intention vs. title, and intention vs. *title + channel + description* (weighted by 0.9). The higher one is used.
5. **Scaling to a percentage.**
   ```
   match = clamp((cosine − 0.05) / 0.55, 0, 1)
   ```
   A cosine of 0.05 or less is 0%; 0.60 or more is 100%. For example, a cosine of 0.38 gives 60%.
6. **Fallback.** While the model is downloading (or if it fails to load), a keyword-and-topic matcher is used instead: normalized Turkish text, prefix stemming, word overlap (title = 1 point, description/channel = 0.5) and a small topic lexicon. When both are available, the final score is the higher of the two.
7. **Drift decision.** A video below the threshold (default 30%, i.e. cosine ≈ 0.22) is *off route*. After N off-route videos in a row (default 2), Rota pauses the video and shows the alert. If any earlier video in the session scored 60% or more, the drift is labelled *reached, then drifted*; otherwise *never reached*.

Hover over a video in the panel to see its semantic score, raw cosine value and keyword score.

## Installation

1. Download or clone this repository.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the folder that contains `manifest.json`.
5. Open or reload `youtube.com` and type your intention.

On first use, the panel shows *"Dil modeli indiriliyor"* (downloading the language model). The model (about 120 MB) is downloaded once from Hugging Face and cached by the browser. Wait for *"Dil modeli (SBERT): hazır"* (model ready) before relying on the scores.

## Using Rota

| Control | What it does |
| --- | --- |
| Yeni niyet (new intention) | Starts a new session with a new intention |
| Eşik (threshold) | Match score below which a video counts as off route: 20%, 30% or 40% |
| Uyar (alert after) | Number of off-route videos in a row before the alert: 2, 3 or 4 |
| Küçült (minimize) | Collapses the panel to a small button |
| Rotaya dön (back to route) | Searches YouTube for your intention |
| Bilinçli devam (continue on purpose) | Dismisses the alert and silences it for 5 videos |

A session resets after 30 minutes of inactivity, and Rota asks for a new intention. The interface is in Turkish.

## Project structure

```
manifest.json      Chrome extension manifest (Manifest V3)
content.js         Runs on YouTube: intention prompt, video detection, scoring, panel and alerts
background.js      Service worker: creates the offscreen page and forwards embedding requests
offscreen.html     Offscreen extension page that hosts the model
offscreen.js       Loads the Sentence-BERT model and returns sentence embeddings
lib/               Transformers.js and ONNX Runtime Web (WebAssembly) builds
```

## Research behind Rota

Before building the extension, we tested whether app-usage logs alone can predict drift. Using the open **LSApp** dataset (Aliannejadi et al., 2021; 292 users, 76,245 sessions after cleaning), we looked at sessions that started in a task app (messaging, email, search, calls, utilities) and whether they reached a feed app (Facebook, Instagram, YouTube and others).

- About 26% of the 43,167 task-started sessions drifted into a feed, and those sessions lasted about 8 times longer (median 6.9 vs. 0.8 minutes).
- For prediction we used the 36,602 task-started sessions of 285 users that lasted longer than zero seconds. A gradient-boosting model reached a ROC AUC of 0.77 on users it had never seen, but a one-line rule based on the user's own past drift rate already reached 0.74.
- Adding the first 60 seconds of in-session app activity improved the AUC by only 0.002.

App logs tell us *who* tends to drift, not *when* a given session goes off course. The missing signal is the match between what the user intended and what is on screen, which is what Rota measures.

## Limitations

- The score boundaries (cosine 0.05 and 0.60) and the default threshold are set by hand from the model's typical score range, not learned from data. The threshold can be adjusted in the panel.
- Descriptions are only used when YouTube has already loaded them on the page. Shorts are usually scored by title only.
- Only YouTube on desktop Chrome is supported.
- Rota is a self-awareness tool, not a diagnosis or treatment. In Türkiye, Yeşilay's YEDAM counselling service (115) offers free support for technology addiction.

## Roadmap

- Learn the score boundaries and threshold from user labels (every *continue on purpose* answer is a label).
- Train a decision model on the similarity curve (current match, slope, off-route streak, whether the intention was ever reached), combined with the history features from our LSApp study.
- Pilot study with team members, then with volunteer students under informed consent.
- Support for more platforms and mobile.

## Third-party components

| Component | License |
| --- | --- |
| [Transformers.js](https://github.com/huggingface/transformers.js) 3.7.6 | Apache-2.0 (see `lib/LICENSE-transformers.txt`) |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (bundled with Transformers.js) | MIT |
| [paraphrase-multilingual-MiniLM-L12-v2](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2) (downloaded at runtime) | Apache-2.0 |

## References

- Aliannejadi, M., Zamani, H., Crestani, F., & Croft, W. B. (2021). Context-aware target apps selection and recommendation for enhancing personal mobile assistants. *ACM Transactions on Information Systems*. https://doi.org/10.1145/3447678
- Chiossi, F., Haliburton, L., Ou, C., Butz, A. M., & Schmidt, A. (2023). Short-form videos degrade our capacity to retain intentions: Effect of context switching on prospective memory. *CHI '23*. https://doi.org/10.1145/3544548.3580778
- Lukoff, K., Lyngs, U., Shirokova, K., Rao, R., Tian, L., Zade, H., Munson, S. A., & Hiniker, A. (2023). SwitchTube: A proof-of-concept system introducing "adaptable commitment interfaces" as a tool for digital wellbeing. *CHI '23*. https://doi.org/10.1145/3544548.3580703
- Monge Roffarello, A., & De Russis, L. (2019). The race towards digital wellbeing: Issues and opportunities. *CHI '19*. https://doi.org/10.1145/3290605.3300616
- Reimers, N., & Gurevych, I. (2019). Sentence-BERT: Sentence embeddings using Siamese BERT-networks. *EMNLP-IJCNLP 2019*. arXiv:1908.10084
- Sohn, S. Y., Rees, P., Wildridge, B., Kalk, N. J., & Carter, B. (2019). Prevalence of problematic smartphone usage and associated mental health outcomes amongst children and young people. *BMC Psychiatry, 19*, 356. https://doi.org/10.1186/s12888-019-2350-x

---

Group 11 · Innovation Campus · Digital Addiction Capstone, 2026
