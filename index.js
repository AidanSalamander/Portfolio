let site = {}, projects = [];
const state = { cat: "All", skill: null, q: "", sort: "new", showAll: false };
const SORTS = {
  new: (a, b) => (b.date || "").localeCompare(a.date || ""),
  old: (a, b) => (a.date || "").localeCompare(b.date || ""),
  az: (a, b) => a.title.localeCompare(b.title)
};

async function init() {
  const [s, all] = await Promise.all([loadJSON("data/site.json"), loadJSON("data/projects.json")]);
  site = s;
  projects = all.filter(p => p.status === "published");

  renderHero();
  renderOverview();
  renderShow();
  renderSkills();
  renderGrid();
  renderAbout();
  renderResume();

  $("#year").textContent = new Date().getFullYear();
  $("#footName").textContent = site.name;

  $("#search").addEventListener("input", e => { state.q = e.target.value.trim().toLowerCase(); renderGrid(); });
  $("#sortSel").addEventListener("change", e => { state.sort = e.target.value; renderGrid(); });
  $("#showSel").addEventListener("change", e => { state.cat = e.target.value; renderGrid(); });
  $("#skillSearch").addEventListener("input", renderSkills);
  $("#skillList").addEventListener("click", e => {
    const b = e.target.closest("[data-skill]");
    if (!b) return;
    const s = b.dataset.skill;
    state.skill = state.skill === s ? null : s;
    renderSkills();
    renderGrid();
  });
  $("#skillFoot").addEventListener("click", e => {
    if (e.target.id === "seeMore") { state.showAll = !state.showAll; renderSkills(); }
  });
  window.addEventListener("hashchange", showTab);
  showTab();
}

function renderHero() {
  document.title = `${site.name} | Portfolio`;
  $("#brandName").textContent = site.name;
  const hero = $("#hero");
  if (site.banner) {
    hero.style.backgroundImage = `url("${bust(site.banner)}")`;
  }
  const av = $("#avatar");
  if (site.avatar) av.innerHTML = `<img src="${esc(bust(site.avatar))}" alt="${esc(site.name)}">`;
  else av.textContent = initials(site.name);
  $("#name").textContent = site.name;
  $("#headline").textContent = site.headline || "";
  $("#location").textContent = site.location || "";
  $("#contactBtn").href = site.email ? `mailto:${site.email}` : "#about";
}

function skillCounts() {
  const m = new Map();
  projects.forEach(p => (p.skills || []).forEach(s => m.set(s, (m.get(s) || 0) + 1)));
  (site.skills || []).forEach(s => { if (!m.has(s)) m.set(s, 0); });
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function renderOverview() {
  const o = site.overview || {};
  $("#overview").innerHTML = `
    ${o.education ? `<div class="ov"><span>Education</span>${esc(o.education)}</div>` : ""}
    ${o.work ? `<div class="ov"><span>Work experience</span>${esc(o.work)}</div>` : ""}
    <div class="stats">
      <div><b>${projects.length}</b><span>Projects</span></div>
      <div><b>${skillCounts().length}</b><span>Skills</span></div>
    </div>`;
}

function renderSkills() {
  const q = $("#skillSearch").value.trim().toLowerCase();
  const list = skillCounts().filter(([s]) => !q || s.toLowerCase().includes(q));
  const shown = state.showAll ? list : list.slice(0, 6);
  $("#skillList").innerHTML = shown.map(([s, n]) =>
    `<button class="skill-row ${state.skill === s ? "active" : ""}" data-skill="${esc(s)}"><span>${esc(s)}</span><b>${n}</b></button>`
  ).join("") || `<p class="muted small">No skills yet.</p>`;
  $("#skillFoot").innerHTML = list.length > 6
    ? `<button class="link-btn" id="seeMore">${state.showAll ? "Show less" : "See more"}</button>`
    : `<span class="muted small">Showing ${shown.length} of ${list.length} skills</span>`;
}

function renderShow() {
  const cats = [...new Set(projects.map(p => p.category).filter(Boolean))];
  $("#showSel").innerHTML = ["All", ...cats].map(c =>
    `<option value="${esc(c)}" ${c === state.cat ? "selected" : ""}>${esc(c)}</option>`).join("");
}

function renderGrid() {
  const list = projects
    .filter(p => state.cat === "All" || p.category === state.cat)
    .filter(p => !state.skill || (p.skills || []).includes(state.skill))
    .filter(p => !state.q || [p.title, p.summary, p.category, ...(p.skills || []), ...(p.tags || [])]
      .join(" ").toLowerCase().includes(state.q))
    .sort(SORTS[state.sort]);

  $("#grid").innerHTML = list.length
    ? list.map(projectCard).join("")
    : `<div class="card empty" style="grid-column:1/-1">No projects match these filters.</div>`;
  $("#count").textContent = `${list.length} project${list.length === 1 ? "" : "s"}`;
}

function renderAbout() {
  $("#aboutText").innerHTML = md(site.about || "");
  $("#aboutLinks").innerHTML = (site.links || []).map(l =>
    `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join("");
}

function renderResume() {
  if (site.resume) {
    $("#resumeBody").innerHTML = `<iframe class="resume-frame" src="${esc(bust(site.resume))}" title="Resume"></iframe>`;
    $("#resumeDl").href = site.resume;
    $("#resumeDl").classList.remove("hidden");
  } else {
    $("#resumeBody").innerHTML = `<div class="empty">No resume uploaded yet. Add one in the Studio under “Profile & photos.”</div>`;
  }
}

function showTab() {
  const tabs = ["portfolio", "about", "resume"];
  const t = tabs.includes(location.hash.slice(1)) ? location.hash.slice(1) : "portfolio";
  document.querySelectorAll("[data-tab]").forEach(a => a.classList.toggle("active", a.dataset.tab === t));
  tabs.forEach(n => $("#view-" + n).classList.toggle("hidden", n !== t));
}

init().catch(err => {
  document.querySelector(".layout").innerHTML = `<div class="card empty">Something went wrong: ${esc(err.message)}</div>`;
});