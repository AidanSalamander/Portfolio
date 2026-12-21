const $ = (sel, root = document) => root.querySelector(sel);

const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const slugify = s => String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const splitList = s => String(s || "").split(",").map(x => x.trim()).filter(Boolean);
const bust = path => path ? `${path}?v=${Date.now()}` : "";
const initials = name => (name || "P").split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase();

function fmtDate(d) {
  if (!d) return "";
  return new Date(d + "T00:00:00").toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

async function loadJSON(path) {
  const res = await fetch(`${path}?v=${Date.now()}`);
  if (!res.ok) throw new Error(`Could not load ${path}`);
  return res.json();
}

// Inline formatting: **bold**, *italic*, [text](https://link)
function inline(s) {
  return s
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
}

// Small markdown renderer: ## headings, - bullets, paragraphs. Escapes HTML first.
function md(text = "") {
  let html = "", inList = false;
  for (const raw of esc(text).split("\n")) {
    const line = raw.trim();
    if (/^- /.test(line)) {
      if (!inList) { html += "<ul>"; inList = true; }
      html += `<li>${inline(line.slice(2))}</li>`;
      continue;
    }
    if (inList) { html += "</ul>"; inList = false; }
    if (line.startsWith("## ")) html += `<h3>${inline(line.slice(3))}</h3>`;
    else if (line) html += `<p>${inline(line)}</p>`;
  }
  if (inList) html += "</ul>";
  return html;
}

// "Label | https://url" per line
function parseLinks(text) {
  return String(text || "").split("\n").map(line => {
    const [a, b] = line.split("|").map(s => s.trim());
    if (b && /^(https?:\/\/|mailto:)/.test(b)) return { label: a || b, url: b };
    if (a && /^(https?:\/\/|mailto:)/.test(a)) return { label: a, url: a };
    return null;
  }).filter(Boolean);
}

const chipList = (arr, cls = "chip") => (arr || []).map(s => `<span class="${cls}">${esc(s)}</span>`).join("");

const isLiked = id => !!localStorage.getItem("liked:" + id);

const ICON_HEART = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-7.5-4.6-9.6-9.1C.9 8.6 3 5 6.6 5c2.1 0 3.4 1.2 4.4 2.6C12 6.2 13.3 5 15.4 5 19 5 21.1 8.6 21.6 11.9 19.5 16.4 12 21 12 21z"/></svg>`;
const ICON_SHARE = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>`;

function toast(msg, isError = false) {
  let t = document.getElementById("toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
  t.textContent = msg;
  t.className = "toast" + (isError ? " error" : "");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add("hidden"), 4500);
}

// Project card for the portfolio grid
function projectCard(p) {
  const cover = (p.photos || [])[0];
  const liked = isLiked(p.id);
  const href = `project.html?id=${encodeURIComponent(p.id)}`;
  return `
    <article class="pcard">
      <a class="thumb" href="${href}">
        ${cover ? `<img src="${esc(cover)}" alt="${esc(p.title)}" loading="lazy">` : `<div class="thumb-empty">No photo yet</div>`}
      </a>
      <div class="pbody">
        <a class="ptitle" href="${href}">${esc(p.title)}</a>
        <p class="psum">${esc(p.summary)}</p>
        <div class="pcat">${esc(p.category || "")}${p.date ? " · " + fmtDate(p.date) : ""}</div>
        <div class="pfoot">
          <button class="icon-btn ${liked ? "on" : ""}" data-heart="${esc(p.id)}" aria-label="Like">${ICON_HEART}</button>
          <button class="icon-btn" data-share="${esc(p.id)}" aria-label="Copy link">${ICON_SHARE}</button>
        </div>
      </div>
    </article>`;
}

// Full project page (used by project.html and the Studio preview)
function projectHTML(p, site = {}) {
  const photos = (p.photos || []).filter(Boolean);
  const carousel = photos.length
    ? `<div class="carousel">
        ${photos.map((src, i) => `<img class="slide${i === 0 ? " on" : ""}" src="${esc(src)}" alt="${esc(p.title)} photo ${i + 1}">`).join("")}
        ${photos.length > 1 ? `
          <button class="nav prev" data-dir="-1" aria-label="Previous">‹</button>
          <button class="nav next" data-dir="1" aria-label="Next">›</button>
          <span class="counter">1 / ${photos.length}</span>` : ""}
       </div>`
    : `<div class="carousel empty-car">No photos added yet</div>`;

  const links = (p.links || []).map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join("");
  const files = (p.files || []).map(f => `<a href="${esc(f.src)}" download>${esc(f.label || "Download")} ↓</a>`).join("");
  const liked = isLiked(p.id);

  return `
    <div class="wrap">
      <a class="back" href="index.html#portfolio">← Back to portfolio</a>
      <div class="detail">
        <div class="card detail-main">
          <div class="detail-top">
            <div>
              <h1>${esc(p.title)}</h1>
              <div class="meta">${esc(p.category || "")}${p.date ? " · " + fmtDate(p.date) : ""}</div>
            </div>
            <div class="icon-row">
              <button class="icon-btn ${liked ? "on" : ""}" data-heart="${esc(p.id)}" aria-label="Like">${ICON_HEART}</button>
              <button class="icon-btn" data-share="${esc(p.id)}" aria-label="Copy link">${ICON_SHARE}</button>
            </div>
          </div>
          ${carousel}
          <p class="psum-lg">${esc(p.summary)}</p>
          <div class="prose">${md(p.description)}</div>
        </div>

        <aside class="detail-side">
          <div class="card author">
            <div class="mini-avatar">${esc(initials(site.name))}</div>
            <div>
              <strong>${esc(site.name || "")}</strong>
              <div class="muted small">${esc(site.overview?.education || "")}</div>
            </div>
          </div>
          <div class="card">
            <h3>${(p.skills || []).length} Skills</h3>
            <div class="chips">${chipList(p.skills) || '<span class="muted small">None listed</span>'}</div>
          </div>
          ${(p.tags || []).length ? `
            <div class="card">
              <h3>Tags</h3>
              <div class="chips">${p.tags.map(t => `<span class="tag">#${esc(t)}</span>`).join("")}</div>
            </div>` : ""}
          ${(p.teammates || []).length ? `
            <div class="card"><h3>Teammates</h3><p>${p.teammates.map(esc).join(", ")}</p></div>` : ""}
          ${links || files ? `
            <div class="card"><h3>Links & files</h3><div class="link-list">${links}${files}</div></div>` : ""}
        </aside>
      </div>
    </div>`;
}

// One global click handler: hearts, share links, and carousel arrows
document.addEventListener("click", e => {
  const heart = e.target.closest("[data-heart]");
  if (heart) {
    const id = heart.dataset.heart;
    const key = "liked:" + id;
    const on = !localStorage.getItem(key);
    on ? localStorage.setItem(key, "1") : localStorage.removeItem(key);
    document.querySelectorAll("[data-heart]").forEach(b => {
      if (b.dataset.heart === id) b.classList.toggle("on", on);
    });
    return;
  }

  const share = e.target.closest("[data-share]");
  if (share) {
    const url = new URL(`project.html?id=${encodeURIComponent(share.dataset.share)}`, location.href).href;
    navigator.clipboard.writeText(url)
      .then(() => toast("Project link copied"))
      .catch(() => prompt("Copy this link:", url));
    return;
  }

  const arrow = e.target.closest(".nav[data-dir]");
  if (arrow) {
    const car = arrow.closest(".carousel");
    const slides = [...car.querySelectorAll(".slide")];
    let i = slides.findIndex(s => s.classList.contains("on"));
    i = (i + Number(arrow.dataset.dir) + slides.length) % slides.length;
    slides.forEach((s, k) => s.classList.toggle("on", k === i));
    car.querySelector(".counter").textContent = `${i + 1} / ${slides.length}`;
  }
});