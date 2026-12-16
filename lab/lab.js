(() => {
  const lab = document.querySelector("[data-lab]");
  const viewport = lab.querySelector(".lab-viewport");
  const stage = lab.querySelector(".lab-stage");
  const empty = lab.querySelector(".lab-empty");
  const status = lab.querySelector(".lab-announcement");
  const searchButton = lab.querySelector(".lab-search-button");
  const dialog = lab.querySelector(".lab-search");
  const query = dialog.querySelector("input");
  const resultList = dialog.querySelector(".lab-results");
  const searchStatus = dialog.querySelector(".lab-search-status");
  const template = lab.querySelector("#lab-card");
  const search = window.rabbitArchiveSearch;
  const data = JSON.parse(document.querySelector("#lab-data").textContent);
  const entries = search.prepare(data.entries);
  const byId = new Map([...entries, ...data.linkedPages].map(entry => [entry.id, entry]));
  const pageKey = url => url.pathname.replace(/\/index\.html$/, "/").replace(/\/$/, "");
  const byPath = new Map([...byId.values()].map(entry => [pageKey(new URL(entry.url, location.href)), entry]));
  const storageKey = `rabbit-lab:v1:${location.pathname}`;
  const cards = new Map();
  const gutter = 16;
  const camera = { x: 0, y: 0, scale: 1 };
  const map = lab.querySelector(".lab-map");
  const mapImage = map.querySelector("svg");
  const zoomReset = map.querySelector('[data-zoom="reset"]');
  let mapFrame;
  let mapDrag;
  let topLayer = 0;
  let cardSequence = 0;
  let saveTimer;
  let bodyIndex;
  let bodyRequest;
  let searchVersion = 0;
  let focusAfterSearch;

  const returnLink = lab.querySelector(".lab-return");
  if (document.referrer) {
    const previous = new URL(document.referrer);
    const siteRoot = new URL(".", location.href);
    if (previous.origin === location.origin && previous.pathname.startsWith(siteRoot.pathname)
      && previous.pathname !== location.pathname) {
      returnLink.href = previous.href;
      returnLink.title = "Back to previous page";
      returnLink.setAttribute("aria-label", returnLink.title);
      returnLink.addEventListener("click", event => {
        if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || history.length < 2) return;
        event.preventDefault();
        history.back();
      });
    }
  }

  function save() {
    clearTimeout(saveTimer);
    try {
      localStorage.setItem(storageKey, JSON.stringify({
        cards: [...cards.values()].sort((a, b) => a.layer - b.layer).map(({ entry, x, y, expanded, size }) => ({ id: entry.id, x, y, expanded, size })),
        camera,
      }));
    } catch {
      // The canvas still works when browser storage is unavailable.
    }
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 140);
  }

  function visibleBounds() {
    return { x: camera.x, y: camera.y, width: viewport.clientWidth / camera.scale, height: viewport.clientHeight / camera.scale };
  }

  function cardBounds(card) {
    return { x: card.x, y: card.y, width: card.node.offsetWidth, height: card.node.offsetHeight };
  }

  function boundsOf(boxes) {
    const left = Math.min(...boxes.map(box => box.x));
    const top = Math.min(...boxes.map(box => box.y));
    const right = Math.max(...boxes.map(box => box.x + box.width));
    const bottom = Math.max(...boxes.map(box => box.y + box.height));
    return { x: left, y: top, width: right - left, height: bottom - top };
  }

  function updateMap() {
    empty.hidden = cards.size > 0;
    map.hidden = cards.size === 0;
    if (mapFrame !== undefined || map.hidden) return;
    mapFrame = requestAnimationFrame(() => {
      mapFrame = undefined;
      const boxes = [...cards.values()].map(cardBounds);
      const visible = visibleBounds();
      const area = boundsOf([...boxes, visible]);
      const pad = Math.max(area.width, area.height) * .04;
      if (!mapDrag) mapImage.setAttribute("viewBox", `${area.x - pad} ${area.y - pad} ${area.width + 2 * pad} ${area.height + 2 * pad}`);
      const rectangles = [...boxes, visible].map((box, index) => {
        const rectangle = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        for (const [key, value] of Object.entries(box)) rectangle.setAttribute(key, value);
        if (index === boxes.length) rectangle.setAttribute("class", "lab-map-view");
        return rectangle;
      });
      mapImage.replaceChildren(...rectangles);
      zoomReset.textContent = `${Math.round(camera.scale * 100)}%`;
      zoomReset.setAttribute("aria-label", `Reset zoom, currently ${zoomReset.textContent}`);
    });
  }

  const sizeObserver = new ResizeObserver(updateMap);
  sizeObserver.observe(viewport);

  function setCamera(x, y, scale = camera.scale) {
    Object.assign(camera, { x, y, scale });
    stage.style.transform = `translate(${-x * scale}px, ${-y * scale}px) scale(${scale})`;
    updateMap();
    scheduleSave();
  }

  function zoomAt(scale, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) {
    const next = Math.min(3, Math.max(Math.min(camera.scale, .05), scale));
    setCamera(camera.x + x / camera.scale - x / next, camera.y + y / camera.scale - y / next, next);
  }

  function fitCards() {
    if (!cards.size) return;
    const { x, y, width, height } = boundsOf([...cards.values()].map(cardBounds));
    const available = Math.max(1, viewport.clientHeight - 64 - map.offsetHeight - 24);
    const scale = Math.min(1, Math.max(1, viewport.clientWidth - 32) / width, available / height);
    setCamera(x + width / 2 - viewport.clientWidth / (2 * scale),
      y + height / 2 - (64 + available / 2) / scale, scale);
  }

  function raise(card) {
    card.layer = ++topLayer;
    card.node.style.zIndex = card.layer;
    scheduleSave();
  }

  function place(card, x, y) {
    card.x = Math.round(x);
    card.y = Math.round(y);
    card.node.style.left = `${card.x}px`;
    card.node.style.top = `${card.y}px`;
    updateMap();
  }

  function nextPosition(node, source) {
    const width = node.offsetWidth;
    const height = node.offsetHeight;
    const fits = (x, y) => [...cards.values()].every(card => card.node === node
      || x >= card.x + card.node.offsetWidth + gutter || x + width + gutter <= card.x
      || y >= card.y + card.node.offsetHeight + gutter || y + height + gutter <= card.y);
    if (source) {
      const right = source.x + source.node.offsetWidth + gutter;
      if (right + width <= camera.x + viewport.clientWidth / camera.scale && fits(right, source.y)) return [right, source.y];
      const below = source.y + source.node.offsetHeight + gutter;
      if (fits(source.x, below)) return [source.x, below];
    }
    const left = camera.x + gutter / camera.scale;
    const top = camera.y + 80 / camera.scale;
    const columns = Math.max(1, Math.floor((viewport.clientWidth / camera.scale - gutter) / (width + gutter)));
    for (let row = 0; ; row += 1) {
      const y = top + row * (height + gutter);
      for (let column = 0; column < columns; column += 1) {
        const x = left + column * (width + gutter);
        if (fits(x, y)) return [x, y];
      }
    }
  }

  function reveal(card, focus = true) {
    raise(card);
    if (focus) card.handle.focus({ preventScroll: true });
    const view = visibleBounds();
    const box = cardBounds(card);
    const padding = gutter / camera.scale;
    const top = 64 / camera.scale;
    const right = view.x + view.width - padding;
    const bottom = view.y + view.height - padding;
    const x = box.x < view.x + padding || box.width > view.width - padding * 2
      ? box.x - padding : Math.max(view.x, box.x + box.width - (right - view.x));
    const y = box.y < view.y + top || box.height > view.height - top - padding
      ? box.y - top : Math.max(view.y, box.y + box.height - (bottom - view.y));
    if (x !== view.x || y !== view.y) setCamera(x, y);
    for (const active of stage.querySelectorAll(".is-highlighted")) active.classList.remove("is-highlighted");
    card.node.classList.add("is-highlighted");
    clearTimeout(card.highlightTimer);
    card.highlightTimer = setTimeout(() => card.node.classList.remove("is-highlighted"), 1100);
  }

  function bindDrag(handle, capturePosition, move, finish = () => {}, settle) {
    handle.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0) return;
      const position = capturePosition(event);
      if (!position) return;
      const { pointerId, clientX, clientY } = event;
      const listeners = new AbortController();
      const options = { signal: listeners.signal };
      let moved = false;
      const stop = update => {
        listeners.abort();
        handle.classList.remove("is-dragging");
        if (moved) finish();
        settle?.(position, moved, update.type === "pointerup");
      };
      window.addEventListener("pointermove", update => {
        if (update.pointerId !== pointerId) return;
        const dx = update.clientX - clientX;
        const dy = update.clientY - clientY;
        if (!moved && Math.hypot(dx, dy) < 4) return;
        moved = true;
        handle.classList.add("is-dragging");
        move(position, dx, dy);
      }, options);
      for (const type of ["pointerup", "pointercancel"]) {
        window.addEventListener(type, update => {
          if (update.pointerId === pointerId) stop(update);
        }, options);
      }
      window.addEventListener("blur", stop, options);
    });
  }

  const background = event => !event.target.closest(".lab-card");
  bindDrag(viewport, event => event.pointerType !== "touch" && background(event)
    ? [camera.x, camera.y] : null, ([x, y], dx, dy) => {
    setCamera(x - dx / camera.scale, y - dy / camera.scale);
  }, save);

  viewport.addEventListener("wheel", event => {
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1;
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      zoomAt(camera.scale * Math.exp(-event.deltaY * unit * .008), event.clientX, event.clientY);
    } else if (!event.target.closest(".lab-card-content, .lab-outline-panel")) {
      event.preventDefault();
      setCamera(camera.x + event.deltaX * unit / camera.scale, camera.y + event.deltaY * unit / camera.scale);
    }
  }, { passive: false });

  const touches = new Map();
  const touchPoint = event => ({ x: event.clientX, y: event.clientY });
  function gesture() {
    const [first, second = first] = touches.values();
    return {
      x: (first.x + second.x) / 2,
      y: (first.y + second.y) / 2,
      distance: Math.hypot(first.x - second.x, first.y - second.y),
    };
  }
  viewport.addEventListener("pointerdown", event => {
    if (event.pointerType !== "touch" || !background(event)) return;
    touches.set(event.pointerId, touchPoint(event));
    viewport.setPointerCapture(event.pointerId);
  });
  viewport.addEventListener("pointermove", event => {
    if (!touches.has(event.pointerId)) return;
    const before = gesture();
    touches.set(event.pointerId, touchPoint(event));
    const after = gesture();
    if (before.distance > 0 && after.distance > 0) zoomAt(camera.scale * after.distance / before.distance, before.x, before.y);
    setCamera(camera.x + (before.x - after.x) / camera.scale, camera.y + (before.y - after.y) / camera.scale);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    viewport.addEventListener(type, event => touches.delete(event.pointerId));
  }

  // Safari trackpads report pinch as a gesture rather than a modified wheel event.
  let gestureScale = 1;
  viewport.addEventListener("gesturestart", event => {
    gestureScale = camera.scale;
    event.preventDefault();
  });
  viewport.addEventListener("gesturechange", event => {
    event.preventDefault();
    zoomAt(gestureScale * event.scale, event.clientX, event.clientY);
  });

  viewport.addEventListener("keydown", event => {
    if (event.target !== viewport) return;
    const movement = { ArrowLeft: [-64, 0], ArrowRight: [64, 0], ArrowUp: [0, -64], ArrowDown: [0, 64] }[event.key];
    if (!movement) return;
    event.preventDefault();
    setCamera(camera.x + movement[0] / camera.scale, camera.y + movement[1] / camera.scale);
  });

  bindDrag(mapImage, event => {
    const matrix = mapImage.getScreenCTM().inverse();
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix);
    const view = visibleBounds();
    const inside = event.target.classList.contains("lab-map-view");
    mapDrag = true;
    return {
      matrix, point,
      offsetX: inside ? point.x - view.x : view.width / 2,
      offsetY: inside ? point.y - view.y : view.height / 2,
    };
  }, ({ matrix, point, offsetX, offsetY }, dx, dy) => {
    setCamera(point.x + dx * matrix.a - offsetX, point.y + dy * matrix.d - offsetY);
  }, save, ({ point }, moved, released) => {
    mapDrag = false;
    if (!moved && released) {
      const view = visibleBounds();
      setCamera(point.x - view.width / 2, point.y - view.height / 2);
    }
    updateMap();
  });

  map.addEventListener("click", event => {
    const action = event.target.closest("[data-zoom]")?.dataset.zoom;
    if (action === "fit") fitCards();
    if (action === "reset") zoomAt(1);
    if (action === "in") zoomAt(camera.scale * 1.25);
    if (action === "out") zoomAt(camera.scale / 1.25);
  });
  window.addEventListener("pagehide", save);

  function insertBody(card, html) {
    const fragment = document.createElement("template");
    fragment.innerHTML = html;
    const article = fragment.content.querySelector(".single-page > article");
    if (!article) throw new Error("Page content unavailable");
    article.querySelectorAll("script, style, link, base, iframe, object, embed, form").forEach(node => node.remove());
    const layout = article.querySelector(".page-reading-layout");
    const outline = layout?.querySelector(".page-reading-sidebar > .page-toc");
    outline?.querySelector(".page-toc-actions")?.remove();
    if (layout) {
      const main = layout.querySelector(".page-reading-main");
      layout.replaceWith(...main.childNodes, ...(outline ? [outline] : []));
    }
    article.querySelector(".page-reading-actions")?.remove();
    const originalUrl = new URL(card.entry.url, location.href);
    const prefix = `lab-content-${card.sequence}-`;
    for (const element of article.querySelectorAll("*")) {
      if (element.id) {
        element.dataset.labAnchor = element.id;
        element.id = prefix + element.id;
      }
      for (const attribute of [...element.attributes]) {
        if (attribute.name.startsWith("on")) element.removeAttribute(attribute.name);
        if (["src", "href", "poster"].includes(attribute.name) && attribute.value) {
          const url = new URL(attribute.value, originalUrl);
          if (["https:", "http:", "mailto:", "tel:", "file:"].includes(url.protocol)) {
            element.setAttribute(attribute.name, url.href);
          } else {
            element.removeAttribute(attribute.name);
          }
        }
      }
      if (element.hasAttribute("srcset")) element.removeAttribute("srcset");
    }
    if (outline) {
      card.outlinePanel.replaceChildren(outline);
      card.outlineButton.hidden = !card.expanded;
    }
    card.body.replaceChildren(article);
  }

  function jumpToAnchor(card, hash, focus = false) {
    if (!hash || !card.expanded) return;
    let anchor = hash.slice(1);
    try { anchor = decodeURIComponent(anchor); } catch { /* Keep a literal percent in the fragment. */ }
    const target = [...card.body.querySelectorAll("[data-lab-anchor]")].find(node => node.dataset.labAnchor === anchor);
    if (target) {
      for (let parent = target.parentElement; parent && parent !== card.body; parent = parent.parentElement) {
        if (parent.matches("details")) parent.open = true;
      }
      if (focus) {
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
      const scroller = card.body.parentElement;
      scroller.scrollTop += (target.getBoundingClientRect().top - scroller.getBoundingClientRect().top) / camera.scale;
    }
  }

  function setOutline(card, open) {
    card.outlinePanel.hidden = !open;
    card.outlineButton.setAttribute("aria-expanded", String(open));
    if (open) card.outlinePanel.querySelector("a")?.focus({ preventScroll: true });
  }

  function sizeCard(card, width, height) {
    card.node.style.setProperty("--lab-width", `${Math.max(0, Math.round(width))}px`);
    card.node.style.setProperty("--lab-height", `${Math.max(0, Math.round(height))}px`);
  }

  async function expand(card, expanded, hash = "") {
    card.expanded = expanded;
    card.expandButton.setAttribute("aria-expanded", String(expanded));
    card.node.classList.toggle("is-expanded", expanded);
    const label = expanded ? "Collapse card" : "Expand card";
    card.expandButton.setAttribute("aria-label", label);
    card.expandButton.dataset.tip = label;
    card.expandButton.querySelector(".lab-icon-expand").hidden = expanded;
    card.expandButton.querySelector(".lab-icon-collapse").hidden = !expanded;
    card.resizeHandle.hidden = !expanded;
    card.fitHeight.hidden = !expanded;
    card.outlineButton.hidden = !expanded || !card.outlinePanel.firstChild;
    if (!expanded) setOutline(card, false);
    card.excerpt.hidden = expanded;
    card.body.hidden = !expanded;
    if (!expanded) return;
    if (!card.loaded && !card.loading) {
      card.body.textContent = "Loading Page…";
      card.loading = fetch(new URL(card.entry.url, location.href)).then(async response => {
        if (!response.ok) throw new Error("Page unavailable");
        insertBody(card, await response.text());
        card.loaded = true;
        card.fitHeight.disabled = false;
      }).catch(() => {
        const retry = document.createElement("button");
        retry.type = "button";
        retry.textContent = "Retry";
        retry.addEventListener("click", () => expand(card, true, hash));
        card.body.replaceChildren(document.createTextNode("Page could not be loaded. "), retry);
      }).finally(() => { card.loading = undefined; });
    }
    await card.loading;
    jumpToAnchor(card, hash);
  }

  function openBodyLink(event, source) {
    const link = event.target.closest("a[href]");
    if (!link || event.defaultPrevented || event.button !== 0) return;
    const target = new URL(link.href);
    if (target.origin !== location.origin) return;
    const entry = byPath.get(pageKey(target));
    if (!entry || link.hasAttribute("download")) return;
    event.preventDefault();
    if (entry.id === source.entry.id && target.hash) {
      jumpToAnchor(source, target.hash);
      return;
    }
    const card = add(entry, { source });
    if (target.hash) expand(card, true, target.hash);
    reveal(card);
    status.textContent = `Opened ${entry.title} on the canvas.`;
    save();
  }

  function add(entry, { source, restored } = {}) {
    const existing = cards.get(entry.id);
    if (existing) return existing;
    const node = template.content.firstElementChild.cloneNode(true);
    const handle = node.querySelector(".lab-handle");
    const card = {
      entry, node, handle, sequence: ++cardSequence,
      body: node.querySelector(".lab-body"),
      excerpt: node.querySelector(".lab-excerpt"),
      expandButton: node.querySelector(".lab-expand"),
      outlineButton: node.querySelector(".lab-outline"),
      outlinePanel: node.querySelector(".lab-outline-panel"),
      resizeHandle: node.querySelector(".lab-resize"),
      fitHeight: node.querySelector(".lab-fit-height"),
      expanded: false,
    };
    handle.textContent = entry.title;
    handle.title = entry.title;
    node.setAttribute("aria-label", entry.title);
    card.excerpt.textContent = entry.excerpt;
    node.querySelector(".lab-original").href = entry.url;
    raise(card);
    cards.set(entry.id, card);
    stage.append(node);
    const coordinates = restored ? [restored.x, restored.y] : nextPosition(node, source);
    place(card, ...coordinates);
    if (Number.isFinite(restored?.size?.width) && Number.isFinite(restored?.size?.height)) {
      card.size = restored.size;
      sizeCard(card, card.size.width, card.size.height);
    }
    if (restored?.expanded) expand(card, true);
    card.expandButton.addEventListener("click", () => {
      expand(card, !card.expanded);
      save();
    });
    node.querySelector(".lab-remove").addEventListener("click", () => {
      sizeObserver.unobserve(node);
      cards.delete(entry.id);
      node.remove();
      updateMap();
      status.textContent = `Removed ${entry.title} from the canvas.`;
      searchButton.focus({ preventScroll: true });
      save();
    });
    node.addEventListener("focusin", () => raise(card));
    node.addEventListener("pointerdown", () => raise(card));
    card.body.addEventListener("click", event => openBodyLink(event, card));
    bindDrag(handle, () => [card.x, card.y], ([x, y], dx, dy) => place(card, x + dx / camera.scale, y + dy / camera.scale), save);
    const dimensions = () => [node.offsetWidth, node.offsetHeight];
    const rememberSize = () => {
      card.size = { width: node.offsetWidth, height: node.offsetHeight };
      sizeCard(card, card.size.width, card.size.height);
      save();
    };
    bindDrag(card.resizeHandle, dimensions, ([width, height], dx, dy) => sizeCard(card, width + dx / camera.scale, height + dy / camera.scale), rememberSize);
    card.fitHeight.addEventListener("click", () => {
      const content = card.body.parentElement;
      const { paddingTop, paddingBottom } = getComputedStyle(content);
      const chrome = node.offsetHeight - content.offsetHeight + parseFloat(paddingTop) + parseFloat(paddingBottom);
      const available = (viewport.clientHeight - 88) / camera.scale;
      sizeCard(card, node.offsetWidth, Math.min(available, card.body.offsetHeight + chrome));
      rememberSize();
    });
    for (const control of [handle, card.resizeHandle]) {
      control.addEventListener("keydown", event => {
        const step = event.shiftKey ? 64 : 16;
        const movement = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
        if (!movement) return;
        event.preventDefault();
        const [dx, dy] = movement;
        if (control === handle) {
          place(card, card.x + dx, card.y + dy);
          reveal(card, false);
          save();
        } else {
          const [width, height] = dimensions();
          sizeCard(card, width + dx, height + dy);
          rememberSize();
        }
      });
    }
    card.outlineButton.addEventListener("click", () => setOutline(card, card.outlinePanel.hidden));
    card.outlinePanel.addEventListener("click", event => {
      const link = event.target.closest("a[href]");
      if (!link || event.button !== 0) return;
      event.preventDefault();
      setOutline(card, false);
      jumpToAnchor(card, new URL(link.href).hash, true);
    });
    node.addEventListener("keydown", event => {
      if (event.key !== "Escape" || card.outlinePanel.hidden) return;
      event.preventDefault();
      setOutline(card, false);
      card.outlineButton.focus();
    });
    node.addEventListener("focusout", event => {
      if (!node.contains(event.relatedTarget)) setOutline(card, false);
    });
    sizeObserver.observe(node);
    return card;
  }

  function renderResults(value) {
    const results = search.find(entries, value, bodyIndex, 24);
    resultList.replaceChildren();
    for (const { entry, snippet } of results) {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      const title = document.createElement("strong");
      title.textContent = entry.title;
      const detail = document.createElement("span");
      detail.textContent = snippet;
      button.append(title, detail);
      button.addEventListener("click", () => {
        focusAfterSearch = add(entry);
        dialog.close();
        status.textContent = `Opened ${entry.title} on the canvas.`;
        save();
      });
      item.append(button);
      resultList.append(item);
    }
    searchStatus.textContent = results.length ? (value ? "" : "Recent Pages") : "No matching Pages.";
  }

  async function updateResults() {
    const value = query.value.trim();
    const version = ++searchVersion;
    renderResults(value);
    if (!value || bodyIndex) return;
    searchStatus.textContent = "Searching Page text…";
    try {
      bodyRequest ||= search.loadBodyIndex().finally(() => { bodyRequest = undefined; });
      bodyIndex = await bodyRequest;
      if (version === searchVersion) renderResults(value);
    } catch {
      if (version === searchVersion) searchStatus.textContent = "Page text is unavailable. Title, tag and excerpt results are shown.";
    }
  }

  function openSearch() {
    if (dialog.open) return;
    query.value = "";
    dialog.showModal();
    updateResults();
    query.focus();
  }

  searchButton.addEventListener("click", openSearch);
  document.addEventListener("keydown", event => {
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k" || event.isComposing) return;
    event.preventDefault();
    if (dialog.open) dialog.close();
    else openSearch();
  });
  dialog.addEventListener("close", () => {
    searchVersion += 1;
    if (focusAfterSearch) {
      reveal(focusAfterSearch);
      focusAfterSearch = undefined;
    }
  });
  query.addEventListener("input", updateResults);
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener("keydown", event => {
    if (event.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      dialog.close();
      return;
    }
    const options = [...resultList.querySelectorAll("button")];
    const index = options.indexOf(document.activeElement);
    if (event.key === "Enter" && event.target === query) {
      event.preventDefault();
      options[0]?.click();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = event.key === "ArrowDown" ? options[index + 1] : options[index - 1];
      (next || (index < 0 && event.key === "ArrowUp" ? options.at(-1) : query))?.focus();
    }
  });

  try {
    const layout = JSON.parse(localStorage.getItem(storageKey));
    const previous = layout?.camera;
    const current = previous && [previous.x, previous.y, previous.scale].every(Number.isFinite) && previous.scale > 0;
    if (current) setCamera(previous.x, previous.y, previous.scale);
    else setCamera(Number(layout?.left) || 0, Number(layout?.top) || 0);
    for (const restored of layout?.cards || []) {
      const entry = byId.get(restored.id);
      if (entry && Number.isFinite(restored.x) && Number.isFinite(restored.y)) {
        add(entry, { restored: { ...restored, y: restored.y + (current ? 0 : 64) } });
      }
    }
  } catch {
    // Start with an empty canvas if browser storage is unavailable.
  }
  updateMap();
})();
