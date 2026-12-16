const T = {
  ar: {
    brand: "ستار كيدز ستوديو", h1: "اعمل فيديو شرح من كام كلمة",
    lead: "اختار شكل الفيديو، اكتب الموضوع، واضغط زر واحد. الفيديو بيتعمل على السيرفر وجاهز تتحمله.",
    s1: "اختار الأسلوب", s2: "اكتب الموضوع", s3: "المقاس", s4: "لغة التعليق",
    more: "كل الأساليب (132)", search: "دوّر على أسلوب…", topic: "الموضوع",
    topicPh: "مثال: ليه السما زرقا؟", script: "النص (اختياري، جملتين لخمس جمل)",
    scriptPh: "اكتب الجمل اللي عايز الفيديو يقولها…", chars: "حرف",
    arabic: "عربي", english: "إنجليزي", go: "اعمل الفيديو",
    download: "تحميل الفيديو", again: "فيديو جديد",
    foot: "مجاني بالكامل · من غير حساب · الفيديو بيتعمل بمحرك explainer-video مفتوح المصدر",
    queueNote: "الفيديو بيتعمل على GitHub Actions. الطلب ممكن يستنى من ٢ لـ ٧ دقايق.",
    needTopic: "اكتب الموضوع الأول.", needStyle: "اختار أسلوب الأول.",
    queued: "الطلب في الطابور…", rendering: "بنعمل الفيديو…",
    waiting: "بنستنى النتيجة…", err: "حصلت مشكلة: ",
    slow: "لسه شغال. الطلبات على GitHub Actions بتاخد لحد ٧ دقايق.",
  },
  en: {
    brand: "Star Kids Studio", h1: "Make an explainer video from a few words",
    lead: "Pick a look, type the topic, press one button. The video renders on the server and downloads here.",
    s1: "Pick a style", s2: "Write the topic", s3: "Size", s4: "Narration language",
    more: "All styles (132)", search: "Search styles…", topic: "Topic",
    topicPh: "e.g. Why is the sky blue?", script: "Script (optional, 2–5 sentences)",
    scriptPh: "The sentences you want the video to say…", chars: "characters",
    arabic: "Arabic", english: "English", go: "Make the video",
    download: "Download video", again: "New video",
    foot: "Free · no account · powered by the open-source explainer-video engine",
    queueNote: "Rendering runs on GitHub Actions. A request can wait 2 to 7 minutes.",
    needTopic: "Type a topic first.", needStyle: "Pick a style first.",
    queued: "Queued…", rendering: "Rendering…",
    waiting: "Waiting for the result…", err: "Something went wrong: ",
    slow: "Still working. GitHub Actions requests can take up to 7 minutes.",
  },
};

const RAW_ENGINE = "https://raw.githubusercontent.com/doorlessai/explainer-video/main/docs/cards/";
const RAW_OUT = "https://raw.githubusercontent.com/bahyfree1/explainer-studio/outputs/out/";
const TOPIC = "starkids-studio-jobs-v1";
const PICK = ["kurzgesagt-cosmos","vox-halftone","fern-3d-crime-room","clean-vector-explainer","infographics-flat-motion","casually-minimal-doodle","teded-editorial-cutout","kinetic-stomp-drums","coldfusion-empire","system-arch-iso","quote-highlighter-reel","cgpgrey-stick-logic"];

const state = { lang: "ar", styleId: null, aspect: "9:16", voice: "ar", styles: [], expanded: false, timer: null };
const $ = (s) => document.querySelector(s);
const t = (k) => T[state.lang][k];

function applyLang() {
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === "ar" ? "rtl" : "ltr";
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const k = el.dataset.i18n;
    if (T[state.lang][k]) el.textContent = T[state.lang][k];
  });
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => { el.placeholder = T[state.lang][el.dataset.i18nPh] || ""; });
  document.querySelectorAll(".lang").forEach((b) => b.classList.toggle("on", b.dataset.lang === state.lang));
  try { renderStyles(); } catch (e) {}
}

async function loadStyles() {
  const r = await fetch("styles.json");
  state.styles = await r.json();
  state.featured = PICK.map((id) => state.styles.find((s) => s.id === id)).filter(Boolean);
  if (!state.featured.length) state.featured = state.styles.slice(0, 12);
  renderStyles();
}

function renderStyles() {
  const list = (state.expanded ? (state.filter ? state.styles.filter((s) => (s.titleEn + " " + s.id).toLowerCase().includes(state.filter)) : state.styles) : state.featured) || [];
  const box = $("#styles");
  box.innerHTML = "";
  list.forEach((s) => {
    const b = document.createElement("button");
    b.className = "tile" + (state.styleId === s.id ? " on" : "");
    b.type = "button";
    b.innerHTML = `<img src="${RAW_ENGINE}${s.id}.webp" alt="" loading="lazy"><span>${s.titleEn}</span>`;
    b.onclick = () => {
      state.styleId = s.id;
      document.querySelectorAll(".tile").forEach((el) => el.classList.remove("on"));
      b.classList.add("on");
    };
    box.appendChild(b);
  });
}

function setStatus(stage, pct, note) {
  $("#status").classList.remove("hidden");
  $("#fill").style.width = pct + "%";
  $("#stage").textContent = stage;
  $("#meta").textContent = note || "";
}

async function start() {
  const topic = $("#topic").value.trim();
  const script = $("#script").value.trim();
  if (!state.styleId) return alert(t("needStyle"));
  if (!topic) return alert(t("needTopic"));
  $("#go").disabled = true;
  $("#result").classList.add("hidden");
  const id = "j" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const job = { id, styleId: state.styleId, topic, script, aspect: state.aspect, lang: state.voice, v: 1 };
  setStatus(t("queued"), 12);
  try {
    await fetch("https://ntfy.sh/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ topic: TOPIC, message: JSON.stringify(job), priority: 3 }),
    });
  } catch (e) {
    setStatus(t("err") + "queue", 8);
    $("#go").disabled = false;
    return;
  }
  const started = Date.now();
  const poll = async () => {
    const elapsed = Math.round((Date.now() - started) / 1000);
    setStatus(elapsed < 60 ? t("queued") : t("rendering"), elapsed < 60 ? 25 : 60, `${elapsed}s · ${elapsed > 240 ? t("slow") : t("waiting")}`);
    try {
      const res = await fetch(`${RAW_OUT}${id}.mp4?t=${Date.now()}`, { method: "HEAD" });
      if (res.ok) {
        clearInterval(state.timer);
        const url = `${RAW_OUT}${id}.mp4`;
        $("#player").src = url;
        $("#dl").href = url;
        $("#dl").setAttribute("download", `explainer-${id}.mp4`);
        $("#result").classList.remove("hidden");
        $("#status").classList.add("hidden");
        $("#go").disabled = false;
        return;
      }
      const err = await fetch(`${RAW_OUT}${id}.error.json?t=${Date.now()}`);
      if (err.ok) {
        clearInterval(state.timer);
        const e = await err.json();
        setStatus(t("err") + (e.error || "render"), 100);
        $("#go").disabled = false;
      }
    } catch (e) {}
    if (elapsed > 900) { clearInterval(state.timer); setStatus(t("err") + "timeout", 100); $("#go").disabled = false; }
  };
  state.timer = setInterval(poll, 5000);
  poll();
}

document.querySelectorAll(".lang").forEach((b) => (b.onclick = () => { state.lang = b.dataset.lang; applyLang(); }));
document.querySelectorAll("#aspect button").forEach((b) => (b.onclick = () => {
  state.aspect = b.dataset.v;
  document.querySelectorAll("#aspect button").forEach((x) => x.classList.remove("on"));
  b.classList.add("on");
}));
document.querySelectorAll("#voice button").forEach((b) => (b.onclick = () => {
  state.voice = b.dataset.v;
  document.querySelectorAll("#voice button").forEach((x) => x.classList.remove("on"));
  b.classList.add("on");
}));
$("#more").onclick = () => {
  state.expanded = !state.expanded;
  $("#search").classList.toggle("hidden", !state.expanded);
  $("#more").textContent = state.expanded ? (state.lang === "ar" ? "أقل" : "Less") : t("more");
  renderStyles();
};
$("#search").oninput = (e) => { state.filter = e.target.value.toLowerCase(); renderStyles(); };
$("#script").oninput = (e) => { $("#count").textContent = e.target.value.length; };
$("#go").onclick = start;
$("#again").onclick = () => {
  $("#result").classList.add("hidden");
  $("#status").classList.add("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
};

loadStyles().catch(() => {});
applyLang();
