(() => {
  "use strict";
  const byId = (id) => document.getElementById(id);
  const rail = byId("toolRail");
  const studioMain = byId("studioMain");
  const toggle = byId("railToggle");
  const tools = [...rail.querySelectorAll("[data-tool]")];
  const views = [...document.querySelectorAll("[data-tool-view]")];
  const expandedKey = "mm-route-studio.tool-rail";
  const toolKey = "mm-route-studio.active-tool";
  const mobile = () => matchMedia("(max-width: 860px)").matches;

  const stored = (key) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const store = (key, value) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      return;
    }
  };

  function setExpanded(expanded) {
    rail.classList.toggle("expanded", expanded);
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.setAttribute(
      "aria-label",
      expanded ? "Collapse tools" : "Expand tools",
    );
    toggle.title = expanded ? "Collapse tools" : "Expand tools";
    document.body.classList.toggle("rail-open", expanded && mobile());
    store(expandedKey, expanded ? "1" : "0");
  }

  function setTool(tool) {
    if (!["GPX2Route3D", "backgroundRemoval"].includes(tool)) return;
    views.forEach((view) => (view.hidden = view.dataset.toolView !== tool));
    tools.forEach((button) => {
      if (button.dataset.tool === tool)
        button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    studioMain.dataset.activeTool = tool;
    store(toolKey, tool);
    if (mobile()) setExpanded(false);
  }

  toggle.addEventListener("click", () =>
    setExpanded(!rail.classList.contains("expanded")),
  );
  tools.forEach((button) =>
    button.addEventListener("click", () => setTool(button.dataset.tool)),
  );
  document.body.addEventListener("click", (event) => {
    if (
      document.body.classList.contains("rail-open") &&
      !rail.contains(event.target)
    ) {
      setExpanded(false);
    }
  });
  matchMedia("(max-width: 860px)").addEventListener("change", () => {
    document.body.classList.remove("rail-open");
  });
  setExpanded(stored(expandedKey) === "1");
  setTool(stored(toolKey) || "GPX2Route3D");
})();

(() => {
  "use strict";
  const byId = (id) => document.getElementById(id);
  const input = byId("bgFile");
  const drop = byId("bgDrop");
  const fname = byId("bgFname");
  const message = byId("bgMsg");
  const stage = byId("bgStage");
  const wrap = byId("bgPreviewWrap");
  const preview = byId("bgPreview");
  const download = byId("bgDownload");
  let sourceUrl = null;
  let resultUrl = null;
  let resultName = "image-no-bg.png";
  let busy = false;

  function setMessage(text, error = false) {
    message.textContent = text;
    message.classList.toggle("err", error);
  }

  function clearSource() {
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    sourceUrl = null;
  }

  function clearResult() {
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = null;
    download.disabled = true;
  }

  function show(url) {
    preview.src = url;
    wrap.hidden = false;
    stage.classList.add("has-image");
  }

  function resultFilename(response, file) {
    const header = response.headers.get("content-disposition") || "";
    const match = header.match(/filename="([^"]+)"/);
    if (match) return match[1];
    return `${file.name.replace(/\.[^.]+$/, "") || "image"}-no-bg.png`;
  }

  async function process(file) {
    if (!file || busy) return;
    if (!file.type.startsWith("image/")) {
      setMessage("Choose an image file.", true);
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setMessage("Image must be 20 MB or smaller.", true);
      return;
    }
    busy = true;
    input.disabled = true;
    setMessage("Removing background…");
    fname.textContent = file.name;
    clearSource();
    clearResult();
    sourceUrl = URL.createObjectURL(file);
    show(sourceUrl);
    wrap.classList.add("busy");
    const form = new FormData();
    form.append("file", file, file.name);
    try {
      const response = await fetch("/api/remove-background", {
        method: "POST",
        body: form,
      });
      const blob = await response.blob();
      if (!response.ok) {
        let detail = "";
        try {
          detail = JSON.parse(await blob.text()).detail;
        } catch {
          detail = "";
        }
        throw new Error(detail || "Background removal failed.");
      }
      clearSource();
      clearResult();
      resultUrl = URL.createObjectURL(blob);
      resultName = resultFilename(response, file);
      download.disabled = false;
      show(resultUrl);
      setMessage("Done. Download the transparent PNG.");
    } catch (error) {
      clearResult();
      setMessage(error.message || "Background removal failed.", true);
    } finally {
      busy = false;
      input.disabled = false;
      wrap.classList.remove("busy");
    }
  }

  input.addEventListener("change", (event) => process(event.target.files[0]));
  ["dragover", "dragenter"].forEach((type) =>
    drop.addEventListener(type, (event) => {
      event.preventDefault();
      drop.classList.add("on");
    }),
  );
  ["dragleave", "drop"].forEach((type) =>
    drop.addEventListener(type, (event) => {
      event.preventDefault();
      drop.classList.remove("on");
    }),
  );
  drop.addEventListener("drop", (event) =>
    process(event.dataTransfer.files[0]),
  );
  download.addEventListener("click", () => {
    if (!resultUrl) return;
    const link = document.createElement("a");
    link.href = resultUrl;
    link.download = resultName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  });
  window.addEventListener("pagehide", () => {
    clearSource();
    clearResult();
  });
})();
