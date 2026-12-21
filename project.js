(async function () {
  const id = new URLSearchParams(location.search).get("id");
  const root = $("#projectRoot");
  $("#year").textContent = new Date().getFullYear();

  try {
    const [site, all] = await Promise.all([loadJSON("data/site.json"), loadJSON("data/projects.json")]);
    $("#brandName").textContent = site.name;

    const p = all.find(x => x.id === id && x.status === "published");
    if (!p) {
      root.innerHTML = `<div class="wrap"><div class="card empty">
        <h2>Project not found</h2>
        <p>It may be a draft, or the link may be wrong.</p>
        <a class="btn" href="index.html#portfolio">Back to portfolio</a>
      </div></div>`;
      return;
    }
    document.title = `${p.title} | ${site.name}`;
    root.innerHTML = projectHTML(p, site);
  } catch (err) {
    root.innerHTML = `<div class="wrap empty">Something went wrong: ${esc(err.message)}</div>`;
  }
})();