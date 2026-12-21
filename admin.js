const REPO = { owner: "AidanSalamander", repo: "Portfolio", branch: "main" };
const API = `https://api.github.com/repos/${REPO.owner}/${REPO.repo}/contents/`;
const TOKEN_KEY = "portfolio_gh_token";
const SLOT_COUNT = 6;

let site = {}, projects = [], skills = [];
let photos = Array(SLOT_COUNT).fill(null);   // each: { src, blob? }
let pendingFile = null;                       // { name, src, blob? }
let currentId = null, pickIndex = null, pickProfile = null;

/* ---------- Basics ---------- */
const token = () => localStorage.getItem(TOKEN_KEY);
function ensureToken() {
  if (token()) return true;
  toast("Connect GitHub at the top of the page first.", true);
  return false;
}
const revokeIfBlob = o => { if (o?.src?.startsWith("blob:")) URL.revokeObjectURL(o.src); };
const textToBytes = t => new TextEncoder().encode(t);
const b64ToText = b64 => {
  const bin = atob(b64.replace(/\n/g, ""));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
};
function bytesToB64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
const safeName = n => n.replace(/[^a-zA-Z0-9._-]+/g, "-");

/* ---------- GitHub API ---------- */
async function gh(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      Authorization: `Bearer ${token()}`,
      ...(options.headers || {})
    }
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub error ${res.status}: ${(await res.text()).slice(0, 160)}`);
  return res.json();
}

async function readRepoFile(path) {
  const d = await gh(`${API}${path}?ref=${REPO.branch}`);
  return d ? { sha: d.sha, text: b64ToText(d.content) } : null;
}

async function writeRepoFile(path, bytes, message) {
  const existing = await gh(`${API}${path}?ref=${REPO.branch}`);
  return gh(`${API}${path}`, {
    method: "PUT",
    body: JSON.stringify({
      message,
      content: bytesToB64(bytes),
      branch: REPO.branch,
      ...(existing ? { sha: existing.sha } : {})
    })
  });
}

async function updateSite(patch, message) {
  const current = await readRepoFile("data/site.json");
  const data = { ...JSON.parse(current.text), ...patch };
  await writeRepoFile("data/site.json", textToBytes(JSON.stringify(data, null, 2)), message);
  site = data;
}

/* ---------- Images ---------- */
async function shrinkImage(file, max = 1600) {
  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    const url = URL.createObjectURL(file);
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("Couldn't read that image. Try JPG or PNG."));
    i.src = url;
  });
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  URL.revokeObjectURL(img.src);
  return new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.85));
}

/* ---------- UI helpers ---------- */
function setBusy(btn, busy, text) {
  if (busy) {
    btn.dataset.label ||= btn.textContent;
    btn.textContent = text;
    btn.disabled = true;
  } else {
    btn.textContent = btn.dataset.label || btn.textContent;
    delete btn.dataset.label;
    btn.disabled = false;
  }
}

function refreshConnection() {
  const connected = !!token();
  $("#connectForm").classList.toggle("hidden", connected);
  $("#connectedView").classList.toggle("hidden", !connected);
}

/* ---------- Project list & editor ---------- */
function renderList() {
  const sorted = [...projects].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  $("#projectList").innerHTML = sorted.map(p => `
    <div class="item ${p.id === currentId ? "active" : ""}">
      <div>
        <strong>${esc(p.title)}</strong>
        <span class="badge ${p.status === "published" ? "published" : "draft"}">${p.status === "published" ? "Live" : "Draft"}</span>
        <div class="meta">${esc(p.category || "")}${p.date ? " · " + fmtDate(p.date) : ""}</div>
      </div>
      <div class="row">
        <a class="btn ghost small" href="project.html?id=${encodeURIComponent(p.id)}" target="_blank">View</a>
        <button class="btn small" data-edit="${esc(p.id)}">Edit</button>
      </div>
    </div>`).join("") || `<p class="muted">No projects yet. Click “+ New” to start.</p>`;
}

function renderSlots() {
  if (photos[photos.length - 1]) photos.push(null);   // always leave one empty box
  $("#slots").innerHTML = photos.map((ph, i) => ph
    ? `<div class="slot filled" data-slot="${i}">
         <img src="${esc(ph.src)}" alt="">
         <button type="button" class="slot-x" data-clear="${i}" aria-label="Remove photo">×</button>
         ${i === 0 ? `<span class="slot-tag">Cover</span>` : ""}
       </div>`
    : `<div class="slot" data-slot="${i}">
         <div class="slot-empty"><span class="plus">+</span>${i === 0 ? "Cover photo" : "Photo " + (i + 1)}</div>
       </div>`
  ).join("");
}

function renderFile() {
  $("#fileSlot").innerHTML = pendingFile
    ? `<div class="filebox"><span>${esc(pendingFile.name)}</span>
         <span class="row"><button type="button" class="btn ghost small" data-pickfile>Replace</button>
         <button type="button" class="btn ghost small" data-clearfile>Remove</button></span></div>`
    : `<div class="filebox"><span class="muted small">No file attached</span>
         <button type="button" class="btn ghost small" data-pickfile>+ Add file</button></div>`;
}

function renderSkills() {
  $("#skillChips").innerHTML = skills.map((s, i) =>
    `<span class="chip">${esc(s)} <button type="button" class="x" data-skill="${i}" aria-label="Remove">×</button></span>`
  ).join("");
}

function updateCount() {
  $("#sumCount").textContent = `${$("#p-summary").value.length}/200`;
}

function refreshEditor() {
  renderSlots();
  renderFile();
  renderSkills();
  updateCount();
  renderList();
}

function formProject() {
  return {
    id: currentId || "preview",
    title: $("#p-title").value.trim() || "Untitled project",
    category: $("#p-category").value.trim(),
    date: $("#p-date").value,
    summary: $("#p-summary").value.trim(),
    description: $("#p-desc").value.trim(),
    skills: [...skills],
    tags: splitList($("#p-tags").value),
    teammates: splitList($("#p-team").value),
    status: document.querySelector('input[name="status"]:checked').value,
    photos: photos.filter(Boolean).map(p => p.src),
    files: pendingFile ? [{ label: pendingFile.name, src: pendingFile.src || "" }] : [],
    links: parseLinks($("#p-links").value)
  };
}

function resetForm() {
  photos.forEach(revokeIfBlob);
  currentId = null;
  skills = [];
  pendingFile = null;
  photos = Array(SLOT_COUNT).fill(null);
  ["#p-title", "#p-category", "#p-date", "#p-summary", "#p-desc", "#p-tags", "#p-team", "#p-links"]
    .forEach(sel => $(sel).value = "");
  document.querySelector('input[name="status"][value="published"]').checked = true;
  $("#editorTitle").textContent = "New project";
  $("#deleteBtn").classList.add("hidden");
  refreshEditor();
}

function loadIntoForm(p) {
  currentId = p.id;
  $("#p-title").value = p.title || "";
  $("#p-category").value = p.category || "";
  $("#p-date").value = p.date || "";
  $("#p-summary").value = p.summary || "";
  $("#p-desc").value = p.description || "";
  $("#p-tags").value = (p.tags || []).join(", ");
  $("#p-team").value = (p.teammates || []).join(", ");
  $("#p-links").value = (p.links || []).map(l => `${l.label} | ${l.url}`).join("\n");
  skills = [...(p.skills || [])];
  pendingFile = p.files?.[0] ? { name: p.files[0].label, src: p.files[0].src } : null;
  const count = Math.max(SLOT_COUNT, (p.photos || []).length);
  photos = Array(count).fill(null).map((_, i) => p.photos?.[i] ? { src: p.photos[i] } : null);
  document.querySelector(`input[name="status"][value="${p.status || "published"}"]`).checked = true;
  $("#editorTitle").textContent = "Edit project";
  $("#deleteBtn").classList.remove("hidden");
  refreshEditor();
  $("#editor").scrollIntoView({ behavior: "smooth" });
}

/* ---------- Save / delete projects ---------- */
async function saveProject() {
  if (!ensureToken()) return;
  const title = $("#p-title").value.trim();
  if (!title) return toast("Please add a title first.", true);

  const btn = $("#saveProject");
  setBusy(btn, true, "Saving…");
  try {
    currentId ||= slugify(title) + "-" + Date.now().toString(36);
    const ts = Date.now().toString(36);

    // 1. Upload new photos
    const outPhotos = [];
    for (const ph of photos.filter(Boolean)) {
      if (ph.blob) {
        const n = outPhotos.length + 1;
        const path = `images/projects/${currentId}/${n}-${ts}.jpg`;
        setBusy(btn, true, `Uploading photo ${n}…`);
        await writeRepoFile(path, new Uint8Array(await ph.blob.arrayBuffer()), `Add photo ${n} to ${title}`);
        revokeIfBlob(ph);
        outPhotos.push(path);
      } else {
        outPhotos.push(ph.src);
      }
    }

    // 2. Upload project file
    let files = [];
    if (pendingFile?.blob) {
      setBusy(btn, true, "Uploading file…");
      const path = `files/projects/${currentId}/${ts}-${safeName(pendingFile.name)}`;
      await writeRepoFile(path, new Uint8Array(await pendingFile.blob.arrayBuffer()), `Add file to ${title}`);
      files = [{ label: pendingFile.name, src: path }];
    } else if (pendingFile) {
      files = [{ label: pendingFile.name, src: pendingFile.src }];
    }

    // 3. Update projects.json
    const project = { ...formProject(), id: currentId, photos: outPhotos, files };
    setBusy(btn, true, "Publishing…");
    const current = await readRepoFile("data/projects.json");
    const list = current ? JSON.parse(current.text) : [];
    const i = list.findIndex(p => p.id === currentId);
    if (i >= 0) list[i] = project; else list.push(project);
    await writeRepoFile("data/projects.json", textToBytes(JSON.stringify(list, null, 2)), `Save project: ${title}`);

    projects = list;
    loadIntoForm(project);
    toast(project.status === "published"
      ? "Published! Your live site updates in about a minute."
      : "Saved as a draft. Only you can see it until you publish.");
  } catch (err) {
    toast(err.message, true);
  } finally {
    setBusy(btn, false);
  }
}

async function deleteProject() {
  if (!ensureToken() || !currentId) return;
  const p = projects.find(x => x.id === currentId);
  if (!confirm(`Delete “${p?.title}”? It will disappear from the site. Its photos stay in the repo.`)) return;
  try {
    const current = await readRepoFile("data/projects.json");
    const list = JSON.parse(current.text).filter(x => x.id !== currentId);
    await writeRepoFile("data/projects.json", textToBytes(JSON.stringify(list, null, 2)), `Delete project: ${p?.title}`);
    projects = list;
    resetForm();
    toast("Project deleted.");
  } catch (err) {
    toast(err.message, true);
  }
}

/* ---------- Profile ---------- */
function renderProfileSlots() {
  $("#bannerSlot").innerHTML = site.banner
    ? `<img src="${esc(bust(site.banner))}" alt=""><span class="slot-tag">Change</span>`
    : `<div class="slot-empty"><span class="plus">+</span>Cover banner<br><span class="small">wide landscape photo</span></div>`;
  $("#avatarSlot").innerHTML = site.avatar
    ? `<img src="${esc(bust(site.avatar))}" alt="">`
    : `<div class="slot-empty"><span class="plus">+</span>Headshot</div>`;
  $("#resumeSlot").innerHTML = site.resume
    ? `<div class="slot-empty"><span class="plus">PDF</span>Resume on file<br><span class="small">click to replace</span></div>`
    : `<div class="slot-empty"><span class="plus">+</span>Upload resume (PDF)</div>`;
}

function fillProfile() {
  $("#s-name").value = site.name || "";
  $("#s-headline").value = site.headline || "";
  $("#s-location").value = site.location || "";
  $("#s-email").value = site.email || "";
  $("#s-edu").value = site.overview?.education || "";
  $("#s-work").value = site.overview?.work || "";
  $("#s-about").value = site.about || "";
  $("#s-links").value = (site.links || []).map(l => `${l.label} | ${l.url}`).join("\n");
  renderProfileSlots();
}

async function saveProfile() {
  if (!ensureToken()) return;
  const btn = $("#saveProfile");
  setBusy(btn, true, "Saving…");
  try {
    await updateSite({
      name: $("#s-name").value.trim(),
      headline: $("#s-headline").value.trim(),
      location: $("#s-location").value.trim(),
      email: $("#s-email").value.trim(),
      about: $("#s-about").value.trim(),
      overview: { education: $("#s-edu").value.trim(), work: $("#s-work").value.trim() },
      links: parseLinks($("#s-links").value)
    }, "Update profile");
    toast("Profile saved.");
  } catch (err) {
    toast(err.message, true);
  } finally {
    setBusy(btn, false);
  }
}

async function handleProfileFile(f) {
  if (!f || !ensureToken()) return;
  try {
    if (pickProfile === "resume") {
      if (f.type !== "application/pdf") throw new Error("The resume must be a PDF.");
      if (f.size > 10 * 1024 * 1024) throw new Error("The resume must be under 10 MB.");
      await writeRepoFile("files/resume.pdf", new Uint8Array(await f.arrayBuffer()), "Update resume");
      await updateSite({ resume: "files/resume.pdf" }, "Update resume link");
    } else {
      const cfg = {
        banner: { path: "images/banner.jpg", max: 1800 },
        avatar: { path: "images/avatar.jpg", max: 800 }
      }[pickProfile];
      const blob = await shrinkImage(f, cfg.max);
      await writeRepoFile(cfg.path, new Uint8Array(await blob.arrayBuffer()), `Update ${pickProfile}`);
      await updateSite({ [pickProfile]: cfg.path }, `Update ${pickProfile}`);
    }
    fillProfile();
    toast("Updated! The live site refreshes in about a minute.");
  } catch (err) {
    toast(err.message, true);
  }
}

/* ---------- Events ---------- */
function wireEvents() {
  $("#connectBtn").onclick = async () => {
    const value = $("#tokenInput").value.trim();
    if (!value) return;
    localStorage.setItem(TOKEN_KEY, value);
    try {
      await gh(`https://api.github.com/repos/${REPO.owner}/${REPO.repo}`);
      $("#tokenInput").value = "";
      toast("Connected to GitHub.");
    } catch (err) {
      localStorage.removeItem(TOKEN_KEY);
      toast("That token didn't work: " + err.message, true);
    }
    refreshConnection();
  };
  $("#disconnectBtn").onclick = () => { localStorage.removeItem(TOKEN_KEY); refreshConnection(); };

  document.querySelectorAll("[data-stab]").forEach(b => b.onclick = () => {
    document.querySelectorAll("[data-stab]").forEach(x => x.classList.toggle("active", x === b));
    $("#tab-projects").classList.toggle("hidden", b.dataset.stab !== "projects");
    $("#tab-profile").classList.toggle("hidden", b.dataset.stab !== "profile");
  });

  $("#newBtn").onclick = resetForm;
  $("#saveProject").onclick = saveProject;
  $("#deleteBtn").onclick = deleteProject;
  $("#previewBtn").onclick = () => {
    $("#previewBody").innerHTML = projectHTML(formProject(), site);
    $("#previewModal").classList.remove("hidden");
  };
  $("#closePreview").onclick = () => $("#previewModal").classList.add("hidden");
  $("#previewModal").onclick = e => { if (e.target.id === "previewModal") e.target.classList.add("hidden"); };

  $("#projectList").onclick = e => {
    const b = e.target.closest("[data-edit]");
    if (b) loadIntoForm(projects.find(p => p.id === b.dataset.edit));
  };

  $("#p-summary").addEventListener("input", updateCount);

  document.querySelectorAll("[data-md]").forEach(btn => btn.onclick = () => {
    const ta = $("#p-desc");
    const s = ta.selectionStart, e = ta.selectionEnd;
    const sel = ta.value.slice(s, e) || "text";
    const map = { h: ["## ", ""], b: ["**", "**"], i: ["*", "*"], ul: ["- ", ""], link: ["[", "](https://)"] };
    const [pre, post] = map[btn.dataset.md];
    ta.setRangeText(pre + sel + post, s, e, "end");
    ta.focus();
  });

  $("#skillInput").addEventListener("keydown", e => {
    if (e.key !== "Enter" && e.key !== ",") return;
    e.preventDefault();
    const v = e.target.value.replace(/,/g, "").trim();
    if (v && !skills.includes(v)) skills.push(v);
    e.target.value = "";
    renderSkills();
  });
  $("#skillChips").onclick = e => {
    const b = e.target.closest("[data-skill]");
    if (!b) return;
    skills.splice(Number(b.dataset.skill), 1);
    renderSkills();
  };

  // Photo boxes
  $("#slots").onclick = e => {
    const clr = e.target.closest("[data-clear]");
    if (clr) {
      const i = Number(clr.dataset.clear);
      revokeIfBlob(photos[i]);
      photos[i] = null;
      renderSlots();
      return;
    }
    const slot = e.target.closest("[data-slot]");
    if (slot) {
      pickIndex = Number(slot.dataset.slot);
      $("#photoInput").click();
    }
  };
  $("#photoInput").onchange = async e => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f || pickIndex === null) return;
    try {
      const blob = await shrinkImage(f, 1600);
      revokeIfBlob(photos[pickIndex]);
      photos[pickIndex] = { src: URL.createObjectURL(blob), blob };
      renderSlots();
    } catch (err) {
      toast(err.message, true);
    }
  };

  // Project file box
  $("#fileSlot").onclick = e => {
    if (e.target.closest("[data-pickfile]")) $("#fileInput").click();
    if (e.target.closest("[data-clearfile]")) { pendingFile = null; renderFile(); }
  };
  $("#fileInput").onchange = e => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) return toast("Files must be under 10 MB.", true);
    pendingFile = { name: f.name, blob: f, src: "" };
    renderFile();
  };

  // Profile photo & resume boxes
  $("#profileSlots").onclick = e => {
    const el = e.target.closest("[data-pick]");
    if (!el) return;
    pickProfile = el.dataset.pick;
    $("#profileFile").accept = pickProfile === "resume" ? "application/pdf" : "image/*";
    $("#profileFile").click();
  };
  $("#profileFile").onchange = e => {
    const f = e.target.files[0];
    e.target.value = "";
    handleProfileFile(f);
  };
  $("#saveProfile").onclick = saveProfile;
}

/* ---------- Start ---------- */
async function init() {
  wireEvents();
  refreshConnection();
  try {
    [site, projects] = await Promise.all([loadJSON("data/site.json"), loadJSON("data/projects.json")]);
  } catch (err) {
    toast(err.message, true);
  }
  const cats = new Set(["Mechanical Engineering", "Engineering", "Robotics", "Research", "Coursework",
    ...projects.map(p => p.category).filter(Boolean)]);
  $("#catList").innerHTML = [...cats].map(c => `<option value="${esc(c)}">`).join("");
  fillProfile();
  resetForm();
}

init();