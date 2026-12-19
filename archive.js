(() => {
  const root = document.querySelector("[data-archive-root]");
  const lab = document.querySelector("[data-lab]");
  if (!root && !lab) return;
  const placeholder = document.getElementById("archive-cover-placeholder")?.innerHTML || "";

  const FACET_KEYS = ["tag", "date", "type"];
  const QUERY_KEYS = ["q", ...FACET_KEYS, "sort"];
  const TYPE_OPTIONS = [{ value: "", label: "All types" }, { value: "post", label: "Posts" }, { value: "reply", label: "Replies" }, { value: "app", label: "Apps" }, { value: "image", label: "Images" }, { value: "audio", label: "Audio" }, { value: "video", label: "Video" }];
  const SORT_OPTIONS = [{ value: "relevance", label: "Relevance" }, { value: "newest", label: "Newest" }, { value: "oldest", label: "Oldest" }];
  const PAGE_SIZE = 30;
  const initialQuery = new URLSearchParams(window.location.search);
  const state = {
    all: [],
    query: initialQuery,
    page: Math.max(1, Number.parseInt(initialQuery.get("page") || "1", 10) || 1),
  };
  const bodyIndexUrl = (root || lab).dataset.archiveText;
  let bodyIndex;
  let bodyRequest;
  let bodyFailed = false;
  let removeOutsideListener = () => {};

  const basePath = new URL(".", window.location.href).pathname.replace(/\/$/, "");
  const siteUrl = (value) => {
    const url = String(value ?? "");
    if (!url || /^(?:https?:|\/\/|mailto:|#)/i.test(url)) return url;
    return url.startsWith("/") && !url.startsWith(`${basePath}/`) ? `${basePath}${url}` : url;
  };
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
  const dateValue = (value) => {
    const parsed = Date.parse(String(value ?? ""));
    return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
  };
  const dateFormatter = new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
  const archiveDay = (value) => {
    const parsed = dateValue(value);
    if (!Number.isFinite(parsed)) return "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    return new Date(parsed + 8 * 3600_000).toISOString().slice(0, 10);
  };
  const formatDate = (day) => day ? dateFormatter.format(new Date(day)) : "Undated";
  const datePrefixes = day => day ? [day.slice(0, 4), day.slice(0, 7), day] : [];
  const compareText = (left, right) => String(left ?? "").localeCompare(String(right ?? ""));

  function normalizeEntry(entry) {
    const value = entry && typeof entry === "object" ? entry : {};
    const tags = Array.isArray(value.tags) ? [...new Set(value.tags.filter((tag) => typeof tag === "string").map((tag) => tag.trim()).filter(Boolean))] : [];
    const title = typeof value.title === "string" ? value.title.trim() : "";
    const excerpt = typeof value.excerpt === "string" ? value.excerpt.trim() : "";
    const coverFit = ["cover", "contain"].includes(value.coverFit) ? value.coverFit : "";
    const position = typeof value.coverPosition === "string" ? /^(\d{1,3})% (\d{1,3})%$/.exec(value.coverPosition) : null;
    const coverPosition = position && Number(position[1]) <= 100 && Number(position[2]) <= 100 ? `${Number(position[1])}% ${Number(position[2])}%` : "";
    return {
      coverFit, coverPosition,
      id: typeof value.id === "string" ? value.id : "",
      url: typeof value.url === "string" ? value.url : "",
      title,
      date: typeof value.date === "string" ? value.date : "",
      day: archiveDay(typeof value.date === "string" ? value.date : ""),
      localOnly: value.localOnly === true,
      tags,
      post: value.post === true,
      reply: value.post === true && value.reply === true,
      bodyOnly: value.post === true && value.bodyOnly === true && Boolean(excerpt),
      app: value.app === true,
      image: Array.isArray(value.mediaTypes) && value.mediaTypes.includes("image"),
      audio: Array.isArray(value.mediaTypes) && value.mediaTypes.includes("audio"),
      video: Array.isArray(value.mediaTypes) && value.mediaTypes.includes("video"),
      excerpt,
      cover: typeof value.cover === "string" ? value.cover : "",
      playback: value.playback === "gif" || value.playback === "video" ? value.playback : "",
      searchable: [title, ...tags].map(text => text.replace(/\s+/g, " ")),
    };
  }

  function updateUrl() {
    const next = new URLSearchParams();
    for (const key of QUERY_KEYS) if (state.query.get(key)) next.set(key, state.query.get(key));
    if (state.page > 1) next.set("page", String(state.page));
    const search = next.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${search ? `?${search}` : ""}`);
  }

  function hasActiveFilters() {
    return QUERY_KEYS.some(key => state.query.has(key));
  }

  function activeSort() {
    return state.query.get("sort") || (state.query.has("q") ? "relevance" : "newest");
  }

  function renderSort() {
    const current = activeSort();
    const select = root.querySelector('[data-archive-select="sort"]');
    select.querySelector("[data-archive-selected]").textContent = SORT_OPTIONS.find(option => option.value === current).label;
    for (const option of select.querySelectorAll('[role="option"]')) {
      option.hidden = option.dataset.value === "relevance" && !state.query.has("q");
      option.setAttribute("aria-selected", String(option.dataset.value === current));
    }
  }

  async function fetchBodyIndex(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error("Archive text unavailable");
    const documents = await response.json();
    if (!Array.isArray(documents) || documents.some(row =>
      !Array.isArray(row) || row.length !== 2 || row.some(value => typeof value !== "string"))) {
      throw new Error("Archive text malformed");
    }
    return new Map(documents);
  }

  function loadBodyIndex() {
    bodyFailed = false;
    bodyRequest = fetchBodyIndex(siteUrl(bodyIndexUrl))
      .then(documents => { bodyIndex = documents; })
      .catch(() => { bodyFailed = true; })
      .finally(() => {
        bodyRequest = undefined;
        if (state.query.get("q")) render();
      });
  }

  function parseSearch(query) {
    // Quoted spans can contain whitespace. Only \" and \\ consume the backslash.
    const tokens = query.match(/(?:\\["\\]|"(?:\\["\\]|[^"\\]|\\(?!["\\]))*(?:"|$)|[^\s"\\]|\\(?!["\\]))+/g) || [];
    const groups = [[]];
    const excluded = [];
    for (const token of tokens) {
      const group = groups.at(-1);
      if (token === "OR" && tokens.length > 1) {
        if (group.length) groups.push([]);
        continue;
      }
      const negative = token.startsWith("-") && token.length > 1;
      const text = (negative ? token.slice(1) : token)
        .replace(/\\(["\\])|"/g, (_, escaped) => escaped ?? "")
        .replace(/\s+/g, " ").trim();
      if (!text) continue;
      const pattern = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "iu");
      (negative ? excluded : group).push(pattern);
    }
    return { groups: groups.filter(group => group.length), excluded };
  }

  function matchEntry(entry, body, { groups, excluded }) {
    const excerpt = entry.excerpt.replace(/\s+/g, " ");
    const matchesTitleOrTag = pattern => entry.searchable.some(text => pattern.test(text));
    if (excluded.some(pattern => matchesTitleOrTag(pattern) || pattern.test(excerpt) || pattern.test(body))) return null;

    if (!groups.length) return { rank: 1, match: null, terms: [] };
    let best = null;
    const terms = new Map();
    for (const group of groups) {
      let firstMatch;
      let bodyOnlyMatch;
      let titleOrTag = false;
      const matched = group.every(pattern => {
        const inTitleOrTag = matchesTitleOrTag(pattern);
        const hit = pattern.exec(body);
        titleOrTag ||= inTitleOrTag;
        firstMatch ||= hit;
        if (hit && !inTitleOrTag && !pattern.test(excerpt)) bodyOnlyMatch ||= hit;
        return inTitleOrTag || hit || pattern.test(excerpt);
      });
      if (!matched) continue;
      for (const pattern of group) terms.set(pattern.source, pattern);
      const rank = titleOrTag ? 0 : 1;
      const match = bodyOnlyMatch || firstMatch;
      if (!best || rank < best.rank || (rank === best.rank && match && !best.match)) best = { rank, match };
    }
    return best && { ...best, terms: [...terms.values()] };
  }

  function countFacet(counts, values) {
    counts.set("", (counts.get("") || 0) + 1);
    for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  }

  function filtered() {
    const query = parseSearch(state.query.get("q") || "");
    const tag = state.query.get("tag") || "";
    const date = state.query.get("date") || "";
    const type = TYPE_OPTIONS.find(option => option.value === state.query.get("type"))?.value;
    const sort = activeSort();
    const direction = sort === "oldest" ? 1 : -1;
    const results = [];
    const facets = { tag: new Map(), date: new Map(), type: new Map() };
    for (const entry of state.all) {
      const tagMatches = !tag || entry.tags.includes(tag);
      const dateMatches = !date || entry.day.startsWith(date);
      const typeMatches = !type || entry[type];
      if (Number(!tagMatches) + Number(!dateMatches) + Number(!typeMatches) > 1) continue;
      const body = bodyIndex?.get(entry.id) || "";
      const result = matchEntry(entry, body, query);
      if (!result) continue;
      // Alternatives in a menu must satisfy the other two filters.
      if (dateMatches && typeMatches) countFacet(facets.tag, entry.tags);
      if (tagMatches && typeMatches) countFacet(facets.date, datePrefixes(entry.day));
      if (tagMatches && dateMatches) countFacet(facets.type, TYPE_OPTIONS.filter(option => option.value && entry[option.value]).map(option => option.value));
      if (tagMatches && dateMatches && typeMatches) results.push({ entry, body, ...result });
    }
    results.sort((left, right) => compareResults(left, right, sort, direction));
    return { results, facets };
  }

  function compareResults(left, right, sort = "relevance", direction = -1) {
    const rankDifference = sort === "relevance" ? left.rank - right.rank : 0;
    if (rankDifference) return rankDifference;
    const dateDifference = (dateValue(left.entry.date) - dateValue(right.entry.date)) * direction;
    if (dateDifference) return dateDifference;
    const idDifference = compareText(right.entry.id, left.entry.id);
    return idDifference || compareText(right.entry.url, left.entry.url);
  }

  function renderFacets(facets) {
    for (const key of FACET_KEYS) {
      const select = root.querySelector(`[data-archive-select="${key}"]`);
      const selected = state.query.get(key) || "";
      for (const option of select.querySelectorAll('[role="option"]')) {
        const value = option.dataset.value;
        const count = facets?.[key].get(value) || 0;
        const outsideDateBranch = key === "date" && (
          (value.length === 7 && !selected.startsWith(value.slice(0, 4))) ||
          (value.length === 10 && !selected.startsWith(value.slice(0, 7)))
        );
        const hidden = outsideDateBranch || Boolean(facets && value && value !== selected && !count);
        if (hidden && document.activeElement === option) select.querySelector(".archive-select-trigger")?.focus();
        option.toggleAttribute("hidden", hidden);
        if (!hidden) {
          const label = facets ? `(${count})` : "";
          const badge = option.querySelector("[data-archive-option-count]");
          if (badge.textContent !== label) badge.textContent = label;
        }
      }
    }
  }

  function highlightText(text, pattern) {
    if (!pattern) return escapeHtml(text);
    let html = "";
    let cursor = 0;
    for (const hit of text.matchAll(pattern)) {
      html += escapeHtml(text.slice(cursor, hit.index)) + "<mark>" + escapeHtml(hit[0]) + "</mark>";
      cursor = hit.index + hit[0].length;
    }
    return html + escapeHtml(text.slice(cursor));
  }

  function snippetRange(body, hit) {
    let start = Math.max(0, hit.index - 24);
    let end = Math.min(body.length, hit.index + hit[0].length + 52);
    // Keep surrogate pairs intact at context boundaries.
    if (/[\uDC00-\uDFFF]/.test(body.charAt(start))) start -= 1;
    if (/[\uDC00-\uDFFF]/.test(body.charAt(end))) end += 1;
    return { start, end };
  }

  function matchSnippets(body, match, terms) {
    const primary = snippetRange(body, match);
    const hits = terms.map(pattern => ({ pattern, hit: pattern.exec(body) })).filter(candidate => candidate.hit);
    for (const { hit } of hits) {
      const end = hit.index + hit[0].length;
      if (hit.index < primary.start && end > primary.start) primary.start = hit.index;
      if (hit.index < primary.end && end > primary.end) primary.end = end;
    }
    const text = body.slice(primary.start, primary.end);
    const extra = hits.find(({ pattern }) => !pattern.test(text));
    if (!extra) return [primary];
    const secondary = snippetRange(body, extra.hit);
    if (extra.hit.index < primary.start) {
      secondary.end = Math.min(secondary.end, primary.start);
      return [secondary, primary];
    }
    secondary.start = Math.max(secondary.start, primary.end);
    return [primary, secondary];
  }

  function card({ entry, body, match, terms }) {
    const pattern = terms.length ? new RegExp(terms.map(term => term.source).sort((a, b) => b.length - a.length).join("|"), "giu") : null;
    const excerpts = match
      ? matchSnippets(body, match, terms).map(({ start, end }) =>
        '<p class="archive-match">' + (start ? "…" : "") +
        highlightText(body.slice(start, end).trim(), pattern) + (end < body.length ? "…" : "") + "</p>").join("")
      : entry.excerpt ? (entry.post ? '<p class="archive-post-excerpt">' : "<p>") + highlightText(entry.excerpt, pattern) + "</p>" : "";
    const browse = !state.query.has("q");
    const hasCover = Boolean(entry.cover);
    const thumbnailStyle = [entry.coverFit ? `--cover-fit:${entry.coverFit}` : "", entry.coverPosition ? `--cover-position:${entry.coverPosition}` : ""].filter(Boolean).join(";");
    const media = hasCover ? `<div class="archive-card-media"${thumbnailStyle ? ` style="${thumbnailStyle}"` : ""}><img loading="lazy" decoding="async" src="${escapeHtml(siteUrl(entry.cover))}" alt="${escapeHtml(entry.title || "Page cover")}"></div>`
      : browse ? `<div class="archive-card-media archive-card-cover-placeholder" aria-hidden="true">${placeholder}</div>` : "";
    const displayTags = entry.tags.includes("测试用例")
      ? ["测试用例", ...entry.tags.filter((tag) => tag !== "测试用例")].slice(0, 3)
      : entry.tags.slice(0, 3);
    const tags = displayTags.map((tag) => `<span>${highlightText(tag, pattern)}</span>`).join("");
    const datetime = entry.date ? ` datetime="${escapeHtml(entry.date)}"` : "";
    const localOnly = entry.localOnly ? '<span class="local-only-badge">Local only</span>' : "";
    const playback = entry.playback ? `<span class="media-playback-badge">${entry.playback === "gif" ? "GIF" : "▶ Video"}</span>` : "";
    const title = entry.bodyOnly || (browse && !entry.title && excerpts) ? "" : `<h2>${highlightText(entry.title || "Untitled Page", pattern)}</h2>`;
    const tagRow = tags ? `<div class="archive-card-tags">${tags}</div>` : "";
    const details = title + excerpts + tagRow;
    return `<article class="archive-card ${hasCover ? "has-cover" : "text-card"}"${browse ? " data-archive-browse-card" : ""}><a href="${escapeHtml(siteUrl(entry.url) || "#")}">${media}<div class="archive-card-body"><div class="archive-card-meta"><time${datetime}>${escapeHtml(formatDate(entry.day))}</time>${localOnly}${playback}</div>${browse ? `<div class="archive-listing-text">${details}</div>` : details}</div></a></article>`;
  }

  function selectControl(key, label, options, selected) {
    const current = options.find((option) => option.value === selected) || options[0];
    const ariaLabel = key === "tag" ? "Filter by tag" : key === "date" ? "Filter by date" : key === "type" ? "Filter by type" : "Sort Pages";
    const menuId = `archive-${key}-options`;
    return `<label class="archive-filter"><span>${label}</span><div class="archive-select" data-archive-select="${key}"><button type="button" class="archive-select-trigger" aria-label="${ariaLabel}" aria-haspopup="listbox" aria-controls="${menuId}" aria-expanded="false"><span data-archive-selected>${escapeHtml(current.label)}</span><span class="archive-select-chevron" aria-hidden="true"></span></button><div class="archive-select-menu" id="${menuId}" role="listbox" hidden>${options.map((option) => `<button type="button" role="option" tabindex="-1" aria-selected="${option.value === current.value}" data-value="${escapeHtml(option.value)}"${key === "date" && option.value ? ` data-date-level="${option.value.length}"` : ""}><span>${escapeHtml(option.label)}</span>${FACET_KEYS.includes(key) ? '<span data-archive-option-count></span>' : ""}</button>`).join("")}</div></div></label>`;
  }

  function renderActiveFilters() {
    const container = root.querySelector("[data-archive-active-filters]");
    if (!container) return;
    const filters = [];
    const query = state.query.get("q");
    if (query) filters.push(`<button type="button" data-clear-filter="q">Search: ${escapeHtml(query)}<span aria-hidden="true"> ×</span></button>`);
    if (state.query.get("tag")) filters.push(`<button type="button" data-clear-filter="tag">Tag: ${escapeHtml(state.query.get("tag"))}<span aria-hidden="true"> ×</span></button>`);
    const type = TYPE_OPTIONS.find(option => option.value && option.value === state.query.get("type"));
    if (type) filters.push(`<button type="button" data-clear-filter="type">${escapeHtml(type.label)}<span aria-hidden="true"> ×</span></button>`);
    if (state.query.get("date")) filters.push(`<button type="button" data-clear-filter="date">Date: ${escapeHtml(state.query.get("date"))}<span aria-hidden="true"> ×</span></button>`);
    const sort = SORT_OPTIONS.find(option => option.value === state.query.get("sort"));
    if (sort) filters.push(`<button type="button" data-clear-filter="sort">Sort: ${sort.label}<span aria-hidden="true"> ×</span></button>`);
    container.hidden = filters.length === 0;
    container.innerHTML = filters.length ? `<div class="archive-active-filter-list">${filters.join("")}</div><button type="button" class="archive-clear-filters" data-archive-clear-filters>Clear filters</button>` : "";
    container.querySelectorAll("[data-clear-filter]").forEach((button) => button.addEventListener("click", () => {
      state.query.delete(button.dataset.clearFilter || "");
      state.page = 1;
      controls();
      render({ focusResults: true });
    }));
    container.querySelector("[data-archive-clear-filters]")?.addEventListener("click", () => {
      state.query = new URLSearchParams();
      state.page = 1;
      controls();
      render({ focusResults: true });
    });
  }

  function render({ focusResults = false } = {}) {
    const query = state.query.get("q");
    renderSort();
    root.querySelector("[data-archive-clear-search]").hidden = !query;
    const resultsRoot = root.querySelector("[data-archive-results]");
    if (query && bodyIndexUrl && !bodyIndex && !bodyFailed && !bodyRequest) loadBodyIndex();
    if (query && bodyRequest) {
      renderFacets(null);
      resultsRoot.innerHTML = "";
      root.querySelector("[data-archive-count]").textContent = "Loading full-text search…";
      root.querySelector("[data-archive-page]").textContent = "";
      root.querySelector(".archive-navigation").hidden = true;
      renderActiveFilters();
      updateUrl();
      if (focusResults) root.querySelector("#archive-results-heading")?.focus({ preventScroll: true });
      return;
    }
    const { results, facets } = filtered();
    renderFacets(facets);
    const totalPages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
    state.page = Math.min(Math.max(1, state.page), totalPages);
    const visible = results.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE);
    const emptyMessage = state.all.length ? "No Pages match these filters." : "No published Pages yet.";
    resultsRoot.innerHTML = visible.length ? visible.map(card).join("") : `<div class="archive-empty"><p>${emptyMessage}</p>${hasActiveFilters() ? '<button type="button" class="archive-clear-filters" data-archive-clear-filters>Clear filters</button>' : ""}</div>`;
    if (query && bodyFailed) {
      resultsRoot.insertAdjacentHTML("afterbegin", '<div class="archive-empty"><p role="status">Full-text search unavailable. Showing title, tag, and excerpt matches.</p><button type="button" class="archive-state-action" data-archive-text-retry>Retry full-text search</button></div>');
      resultsRoot.querySelector("[data-archive-text-retry]").addEventListener("click", () => {
        loadBodyIndex();
        render({ focusResults: true });
      });
    }
    root.querySelector("[data-archive-count]").textContent = `${results.length} Page${results.length === 1 ? "" : "s"}`;
    root.querySelector("[data-archive-page]").textContent = `Page ${state.page} of ${totalPages}`;
    const navigation = root.querySelector(".archive-navigation");
    navigation.hidden = totalPages === 1;
    const nearby = new Set([1, state.page - 1, state.page, state.page + 1, totalPages]);
    const pages = totalPages <= 5 ? Array.from({ length: totalPages }, (_, index) => index + 1)
      : [...nearby].filter((page) => page >= 1 && page <= totalPages).sort((a, b) => a - b);
    root.querySelector("[data-archive-page-buttons]").innerHTML = pages.map((page, index) => {
      const gap = index > 0 && page - pages[index - 1] > 1;
      if (gap && page - pages[index - 1] === 2) return pageButton(page - 1) + pageButton(page);
      return (gap ? '<span class="archive-page-gap" aria-hidden="true">…</span>' : "") + pageButton(page);
    }).join("");
    root.querySelector("[data-archive-prev]").disabled = state.page <= 1;
    root.querySelector("[data-archive-next]").disabled = state.page >= totalPages;
    renderActiveFilters();
    resultsRoot.querySelector("[data-archive-clear-filters]")?.addEventListener("click", () => {
      state.query = new URLSearchParams();
      state.page = 1;
      controls();
      render({ focusResults: true });
    });
    updateUrl();
    if (focusResults) root.querySelector("#archive-results-heading")?.focus({ preventScroll: true });
  }

  function pageButton(page) {
    return `<button type="button" data-archive-go="${page}" aria-label="Page ${page}"${page === state.page ? ' aria-current="page"' : ""}>${page}</button>`;
  }

  function normalizeQuery(options) {
    const query = state.query.get("q")?.trim() || "";
    if (query) state.query.set("q", query);
    else state.query.delete("q");
    if (!state.query.has("date") && state.query.has("year")) state.query.set("date", state.query.get("year"));
    state.query.delete("year");
    for (const key of FACET_KEYS) {
      const value = state.query.get(key) || "";
      if (!value || !options[key].some((option) => option.value === value)) state.query.delete(key);
    }
    if (!["newest", "oldest"].includes(state.query.get("sort"))) state.query.delete("sort");
  }

  function controls() {
    const dates = [...new Set(state.all.flatMap(entry => datePrefixes(entry.day)))].sort((left, right) => {
      if (right.startsWith(left) && right.length > left.length) return -1;
      if (left.startsWith(right) && left.length > right.length) return 1;
      return right.localeCompare(left);
    });
    const tags = [...new Set(state.all.flatMap((entry) => entry.tags))].sort((left, right) => left.localeCompare(right));
    const options = {
      type: TYPE_OPTIONS,
      tag: [{ value: "", label: "All tags" }, ...tags.map((tag) => ({ value: tag, label: tag }))],
      date: [{ value: "", label: "All dates" }, ...dates.map(value => ({ value, label: value }))],
    };
    normalizeQuery(options);
    removeOutsideListener();
    const syntaxOpen = root.querySelector(".archive-search-syntax")?.open;
    root.innerHTML = `<section class="archive-controls"><label class="archive-search"><span>Search</span><div class="archive-search-field"><input data-archive-query aria-label="Search title, tags, or full text" type="search" placeholder="Title, tags, or full text" value="${escapeHtml(state.query.get("q") || "")}"><button type="button" data-archive-clear-search aria-label="Clear search" hidden>Clear</button></div></label>${selectControl("tag", "Tag", options.tag, state.query.get("tag") || "")}${selectControl("date", "Date", options.date, state.query.get("date") || "")}${selectControl("type", "Type", options.type, state.query.get("type") || "")}${selectControl("sort", "Sort", SORT_OPTIONS, activeSort())}</section><details class="archive-search-syntax"${syntaxOpen ? " open" : ""}><summary>Search syntax</summary><p>Use spaces for all terms, uppercase <code>OR</code> for alternatives, <code>-term</code> to exclude, and double quotes for phrases. Use <code>&#92;&quot;</code> for a literal quote and <code>&#92;&#92;</code> for a backslash.</p></details><div class="archive-active-filters" data-archive-active-filters hidden></div><div class="archive-summary" role="status" aria-live="polite"><strong data-archive-count></strong><span data-archive-page></span></div><h2 id="archive-results-heading" class="archive-visually-hidden" tabindex="-1">Archive results</h2><section class="archive-results" aria-live="polite" aria-labelledby="archive-results-heading" data-archive-results></section><nav class="archive-navigation" aria-label="Archive pagination"><button data-archive-prev aria-label="Previous Archive page" type="button"><span class="archive-page-arrow" aria-hidden="true">‹</span><span class="archive-page-label">Previous</span></button><span class="archive-page-buttons" data-archive-page-buttons></span><button data-archive-next aria-label="Next Archive page" type="button"><span class="archive-page-label">Next</span><span class="archive-page-arrow" aria-hidden="true">›</span></button></nav>`;
    const query = root.querySelector("[data-archive-query]");
    const updateQuery = () => {
      const value = query.value.trim();
      if (value === (state.query.get("q") || "")) return;
      if (value) state.query.set("q", value);
      else state.query.delete("q");
      state.page = 1;
      render();
    };
    query.addEventListener("input", event => { if (!event.isComposing) updateQuery(); });
    query.addEventListener("compositionend", updateQuery);
    root.querySelector("[data-archive-clear-search]").addEventListener("click", () => {
      state.query.delete("q");
      state.page = 1;
      controls();
      render({ focusResults: true });
    });
    const closeMenus = () => root.querySelectorAll(".archive-select.is-open").forEach((select) => {
      select.classList.remove("is-open");
      select.querySelector(".archive-select-trigger")?.setAttribute("aria-expanded", "false");
      const menu = select.querySelector(".archive-select-menu");
      if (menu) menu.hidden = true;
    });
    const openMenu = (select, focusSelected = false) => {
      closeMenus();
      select.classList.add("is-open");
      select.querySelector(".archive-select-trigger")?.setAttribute("aria-expanded", "true");
      const menu = select.querySelector(".archive-select-menu");
      if (menu) menu.hidden = false;
      if (focusSelected) select.querySelector('[role="option"][aria-selected="true"]')?.focus();
    };
    root.querySelectorAll("[data-archive-select]").forEach((select) => {
      const trigger = select.querySelector(".archive-select-trigger");
      trigger.addEventListener("click", () => select.classList.contains("is-open") ? closeMenus() : openMenu(select));
      trigger.addEventListener("keydown", (event) => {
        if (event.key === "Escape") { event.preventDefault(); closeMenus(); trigger.focus(); return; }
        if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) { event.preventDefault(); openMenu(select, true); }
      });
      select.querySelectorAll('[role="option"]').forEach((option) => option.addEventListener("click", () => {
        const key = select.dataset.archiveSelect;
        const value = option.dataset.value || "";
        if (value && !(key === "sort" && value === "relevance")) state.query.set(key, value);
        else state.query.delete(key);
        state.page = 1;
        closeMenus();
        controls();
        const drillDown = key === "date" && (value.length === 4 || value.length === 7);
        render({ focusResults: !drillDown });
        if (drillDown) {
          const dateSelect = root.querySelector('[data-archive-select="date"]');
          const hasChildren = [...dateSelect.querySelectorAll('[role="option"]:not([hidden])')]
            .some(child => child.dataset.value.startsWith(value + "-"));
          if (hasChildren) openMenu(dateSelect, true);
          else root.querySelector("#archive-results-heading")?.focus({ preventScroll: true });
        }
      }));
      select.querySelectorAll('[role="option"]').forEach((option) => option.addEventListener("keydown", (event) => {
        const optionList = [...select.querySelectorAll('[role="option"]:not([hidden])')];
        const index = optionList.indexOf(option);
        if (event.key === "ArrowDown") { event.preventDefault(); optionList[(index + 1) % optionList.length].focus(); }
        if (event.key === "ArrowUp") { event.preventDefault(); optionList[(index - 1 + optionList.length) % optionList.length].focus(); }
        if (event.key === "Home") { event.preventDefault(); optionList[0].focus(); }
        if (event.key === "End") { event.preventDefault(); optionList.at(-1).focus(); }
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); option.click(); }
        if (event.key === "Escape") { event.preventDefault(); closeMenus(); trigger.focus(); }
      }));
    });
    const outsideListener = (event) => { if (!root.contains(event.target)) closeMenus(); };
    document.addEventListener("pointerdown", outsideListener);
    removeOutsideListener = () => document.removeEventListener("pointerdown", outsideListener);
    root.querySelector(".archive-navigation").addEventListener("click", (event) => {
      const button = event.target.closest("button");
      if (!button || button.disabled) return;
      const page = button.hasAttribute("data-archive-next") ? state.page + 1
        : button.hasAttribute("data-archive-prev") ? state.page - 1 : Number(button.dataset.archiveGo);
      if (page === state.page) return;
      state.page = page;
      render({ focusResults: true });
      root.querySelector(".archive-summary").scrollIntoView({ block: "start", behavior: "instant" });
    });
  }

  if (!root) {
    window.rabbitArchiveSearch = {
      loadBodyIndex: () => fetchBodyIndex(siteUrl(bodyIndexUrl)),
      prepare: entries => entries.map(normalizeEntry),
      find(entries, query, documents, limit) {
        const parsed = parseSearch(query);
        return entries.flatMap(entry => {
          const body = documents?.get(entry.id) || "";
          const result = matchEntry(entry, body, parsed);
          return result ? [{ entry, body, ...result }] : [];
        }).sort((left, right) => compareResults(left, right)).slice(0, limit).map(({ entry, body, match, terms }) => ({
          entry,
          snippet: match ? matchSnippets(body, match, terms)
            .map(({ start, end }) => body.slice(start, end).trim()).join(" … ") : entry.excerpt,
        }));
      },
    };
    return;
  }

  window.addEventListener("popstate", () => {
    state.query = new URLSearchParams(window.location.search);
    state.page = Math.max(1, Number.parseInt(state.query.get("page") || "1", 10) || 1);
    controls();
    render();
  });

  async function loadIndex() {
    removeOutsideListener();
    try {
      const embedded = document.getElementById("archive-index");
      let entries;
      if (embedded) {
        entries = JSON.parse(embedded.textContent);
      } else {
        root.innerHTML = '<p class="archive-empty archive-loading" role="status" aria-live="polite">Loading Pages…</p>';
        const response = await fetch(`${basePath}/page-index.json`, { cache: "no-store" });
        if (!response.ok) throw new Error("Archive index unavailable");
        entries = await response.json();
      }
      if (!Array.isArray(entries)) throw new Error("Archive index malformed");
      state.all = entries.map(normalizeEntry);
      controls();
      render();
    } catch {
      root.innerHTML = '<div class="archive-empty" role="alert"><p>The Page index could not be loaded. Please try again later.</p><button type="button" class="archive-state-action" data-archive-retry>Try again</button></div>';
      root.querySelector("[data-archive-retry]")?.addEventListener("click", loadIndex);
    }
  }

  root.addEventListener("error", (event) => {
    const media = event.target.closest?.(".archive-card-media");
    const card = media?.closest(".archive-card");
    if (!card || !event.target.matches("img")) return;
    if (card.hasAttribute("data-archive-browse-card")) {
      media.classList.add("archive-card-cover-placeholder");
      media.setAttribute("aria-hidden", "true");
      media.innerHTML = placeholder;
    } else {
      media.remove();
    }
  }, true);
  loadIndex();
})();
