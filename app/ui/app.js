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
    needTopic: "اكتب الموضوع الأول.", needStyle: "اختار أسلوب الأول.",
    stages: { queued: "في الطابور…", script: "بنجهّز النص والصوت…", audio: "بنركّب الصوت…", render: "بنعمل الفيديو…", done: "خلص!" },
    waiting: "بنستنى السيرفر يصحى… أول تشغيل بياخد دقيقة.",
    queuePos: "مستني دوره — قبلك", err: "حصلت مشكلة: ",
    doneMsg: "الفيديو جاهز.", tooLong: "النص طويل شوية، قصّره وابعت تاني.",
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
    needTopic: "Type a topic first.", needStyle: "Pick a style first.",
    stages: { queued: "Queued…", script: "Writing script and voice…", audio: "Mixing audio…", render: "Rendering video…", done: "Done!" },
    waiting: "Waking the server… first start takes a minute.",
    queuePos: "Waiting behind", err: "Something went wrong: ",
    doneMsg: "Your video is ready.", tooLong: "That script is a bit long — shorten it and try again.",
  },
};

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
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => {
    el.placeholder = T[state.lang][el.dataset.i18nPh] || "";
  });
  document.querySelectorAll(".lang").forEach((b) => b.classList.toggle("on", b.dataset.lang === state.lang));
  renderStyles();
  if (state.lastStage) setStage(state.lastStage, state.lastQueue);
}

async function loadStyles() {
  const r = await fetch("/api/styles");
  state.styles = await r.json();
  const pick = ["kurzgesagt-cosmos", "vox-halftone", "fern-3d-crime-room", "clean-vector-explainer", "infographics-flat-motion", "casually-minimal-doodle", "teded-editorial-cutout", "kinetic-stomp-drums", "coldfusion-empire", "system-arch-iso", "quote-highlighter-reel", "cgpgrey-stick-logic"];
  state.featured = state.styles.filter((s) => pick.includes(s.id)).sort((a, b) => pick.indexOf(a.id) - pick.indexOf(b.id));
  if (!state.featured.length) state.featured = state.styles.slice(0, 12);
  renderStyles();
}

function name(s) {
  if (state.lang === "ar") return s.titleZh ? s.titleEn : s.titleEn;
  return s.titleEn;
}

function renderStyles() {
  const list = state.expanded ? (state.filter ? state.styles.filter((s) => (s.titleEn + " " + s.id).toLowerCase().includes(state.filter)) : state.styles) : state.featured;
  const box = $("#styles");
  box.innerHTML = "";
  list.forEach((s) => {
    const b = document.createElement("button");
    b.className = "tile" + (state.styleId === s.id ? " on" : "");
    b.type = "button";
    b.innerHTML = `${s.thumb ? `<img src="${s.thumb}" alt="" loading="lazy">` : ""}<span>${name(s)}</span>`;
    b.onclick = () => {
      state.styleId = s.id;
      document.querySelectorAll(".tile").forEach((el) => el.classList.remove("on"));
      b.classList.add("on");
    };
    box.appendChild(b);
  });
}

function setStage(stage, queue) {
  state.lastStage = stage;
  state.lastQueue = queue;
  $("#status").classList.remove("hidden");
  const pct = { queued: 8, script: 25, audio: 45, render: 70, done: 100 }[stage] || 10;
  $("#fill").style.width = pct + "%";
  let line = t("stages")[stage] || stage;
  if (stage === "queued" && queue > 0) line += ` — ${t("queuePos")} ${queue}`;
  $("#stage").textContent = line;
}

async function poll(id, startedAt) {
  try {
    const r = await fetch(`/api/job/${id}`);
    const j = await r.json();
    setStage(j.status === "done" ? "done" : j.stage, j.queue);
    $("#meta").textContent = `${j.elapsed}s${j.duration ? ` · ${j.duration}s video` : ""}`;
    if (j.status === "done") {
      clearInterval(state.timer);
      $("#player").src = j.videoUrl;
      $("#dl").href = j.videoUrl;
      $("#dl").setAttribute("download", `explainer-${id}.mp4`);
      $("#result").classList.remove("hidden");
      $("#status").classList.add("hidden");
      $("#go").disabled = false;
      return;
    }
    if (j.status === "error") {
      clearInterval(state.timer);
      $("#stage").textContent = t("err") + j.error;
      $("#go").disabled = false;
      return;
    }
    if (Date.now() - startedAt > 8000 && !state.everRunning) {
      $("#meta").textContent = t("waiting");
    }
    if (j.status === "running") state.everRunning = true;
  } catch (e) {
    $("#meta").textContent = t("waiting");
  }
}

async function start() {
  const topic = $("#topic").value.trim();
  const script = $("#script").value.trim();
  if (!state.styleId) return alert(t("needStyle"));
  if (!topic) return alert(t("needTopic"));
  $("#go").disabled = true;
  $("#result").classList.add("hidden");
  state.everRunning = false;
  setStage("queued", 0);
  const startedAt = Date.now();
  try {
    const r = await fetch("/api/render", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ styleId: state.styleId, topic, script, aspect: state.aspect, lang: state.voice }),
    });
    const j = await r.json();
    if (!j.jobId) throw new Error(j.error || "no job");
    state.timer = setInterval(() => poll(j.jobId, startedAt), 2000);
    poll(j.jobId, startedAt);
  } catch (e) {
    $("#stage").textContent = t("waiting");
    $("#go").disabled = false;
  }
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
  $("#more").textContent = state.expanded ? "أقل" : t("more");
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

applyLang();
loadStyles().catch(() => {});
