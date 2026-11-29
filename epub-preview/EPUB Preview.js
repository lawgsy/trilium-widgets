import { defineWidget } from "trilium:preact";

// REPLACE THIS ID WITH THE NOTE ID OF YOUR IMPORTED FILE:
const JSZIP_NOTE_ID = "REPLACE_THIS_WITH_JSZIP_NOTE_ID"; // Replace with the actual note ID containing JSZip code, leave the quotes in place

const MAX_CACHE_SIZE = 150;
const STORAGE_KEY = "trilium_epub_cover_cache_v1";
const MAX_PERSISTED_DATA_URL_LENGTH = 700_000;
const STYLE_ID = "trilium-epub-cover-style";

let jszipPromise = null;
let widgetState = null;

function ensureCoverStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    /* Standard / Grid book cards */
    .tn-card-frame.note-book-card[data-epub-has-cover="1"] .note-book-content > :not([data-epub-cover-host="1"]):not(.file-footer) {
      display: none !important;
    }
    .tn-card-frame.note-book-card[data-epub-has-cover="1"] .note-book-content {
      display: flex !important;
      flex-direction: column !important;
      flex: 1 1 auto !important;
      min-height: 0 !important;
    }
    .tn-card-frame.note-book-card[data-epub-has-cover="1"] .note-book-content > .file-footer {
      flex: 0 0 auto !important;
      width: 100% !important;
    }

    /* Dashboard GridStack cards */
    .grid-stack-item[data-epub-has-cover="1"] .grid-stack-item-content.dashboard-widget {
      display: flex !important;
      flex-direction: column !important;
      min-height: 0 !important;
    }
    .grid-stack-item[data-epub-has-cover="1"] .grid-stack-item-content.dashboard-widget > :not(.dashboard-widget-header):not([data-epub-cover-host="1"]):not(.file-footer) {
      display: none !important;
    }
    .grid-stack-item[data-epub-has-cover="1"] .grid-stack-item-content.dashboard-widget > .file-footer {
      flex: 0 0 auto !important;
      width: 100% !important;
    }
    .grid-stack-item[data-epub-has-cover="1"] .grid-stack-item-content.dashboard-widget > .file-footer {
      display: flex !important;
      flex-direction: column !important;
      align-items: stretch !important;
      gap: 6px !important;
      padding: 6px 10px 10px !important;
    }
    .grid-stack-item[data-epub-has-cover="1"] .grid-stack-item-content.dashboard-widget > .file-footer > * {
      width: 100% !important;
      margin: 0 !important;
    }

    /* Shared cover host & image styling */
    [data-epub-has-cover="1"] [data-epub-cover-host="1"] {
      display: flex !important;
      align-items: center !important;
      justify-content: center !important;
      flex: 1 1 auto !important;
      min-height: 0 !important;
      width: 100% !important;
      height: 100% !important;
      max-height: 260px !important;
      overflow: hidden !important;
      padding: 10px !important;
      box-sizing: border-box !important;
    }
    [data-epub-has-cover="1"] [data-epub-cover-host="1"] img {
      display: block !important;
      margin: auto !important;
      width: auto !important;
      height: auto !important;
      max-width: 100% !important;
      max-height: 100% !important;
      object-fit: contain !important;
      border-radius: 4px !important;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35) !important;
    }
  `;
  document.head.appendChild(style);
}

function evalInGlobal(code) {
  const fn = new Function("window", "globalThis", `${code}\n`);
  fn(window, globalThis);
}

function loadPersistedCache() {
  const map = new Map();
  try {
    const raw = window.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return map;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const [k, v] of parsed) {
        if (typeof k === "string" && (typeof v === "string" || v === null)) {
          map.set(k, v);
        }
      }
    }
  } catch (_) {}
  return map;
}

function persistCache(map) {
  try {
    const entries = [...map.entries()]
      .filter(([, v]) => typeof v === "string" && v.length <= MAX_PERSISTED_DATA_URL_LENGTH)
      .slice(-MAX_CACHE_SIZE);
    window.localStorage?.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch (_) {
    try {
      const entries = [...map.entries()]
        .filter(([, v]) => typeof v === "string" && v.length <= MAX_PERSISTED_DATA_URL_LENGTH)
        .slice(-Math.floor(MAX_CACHE_SIZE / 2));
      window.localStorage?.setItem(STORAGE_KEY, JSON.stringify(entries));
    } catch (_) {}
  }
}

function setBoundedCache(map, key, value, maxSize = MAX_CACHE_SIZE) {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= maxSize) {
    const oldestKey = map.keys().next().value;
    map.delete(oldestKey);
  }
  map.set(key, value);
  if (typeof value === "string") {
    persistCache(map);
  }
}

async function fetchNoteJson(noteId) {
  const resp = await fetch(`api/notes/${encodeURIComponent(noteId)}`);
  if (!resp.ok) return null;
  return resp.json().catch(() => null);
}

async function fetchNoteContent(noteId) {
  const id = encodeURIComponent(noteId);

  const blobResp = await fetch(`api/notes/${id}/blob`);
  if (blobResp.ok) {
    const text = await blobResp.text();
    const trimmed = text.trim();
    if (trimmed.startsWith("{") && trimmed.includes('"content"')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (typeof parsed.content === "string") return parsed.content;
      } catch (_) {}
    }
    return text;
  }

  const json = await fetchNoteJson(noteId);
  if (json) {
    if (typeof json.content === "string") return json.content;
    if (typeof json.blob?.content === "string") return json.blob.content;
    if (typeof json.data === "string") return json.data;
  }

  throw new Error(`HTTP ${blobResp.status} fetching content for note ${noteId}`);
}

async function fetchNoteAttachments(noteId) {
  const attResp = await fetch(`api/notes/${encodeURIComponent(noteId)}/attachments`);
  if (!attResp.ok) return [];
  const data = await attResp.json().catch(() => []);
  return Array.isArray(data) ? data : (data.attachments || []);
}

async function ensureJSZip() {
  if (window.JSZip) {
    return window.JSZip;
  }

  if (!jszipPromise) {
    jszipPromise = (async () => {
      const jszipCode = await fetchNoteContent(JSZIP_NOTE_ID);
      evalInGlobal(jszipCode);

      if (!window.JSZip) {
        throw new Error("window.JSZip was not exposed after evaluating JSZip note.");
      }

      return window.JSZip;
    })().catch((err) => {
      jszipPromise = null;
      throw err;
    });
  }

  return jszipPromise;
}

function isZipBuffer(buffer) {
  if (!buffer || buffer.byteLength < 4) return false;
  const bytes = new Uint8Array(buffer, 0, 4);
  return bytes[0] === 0x50 && bytes[1] === 0x4b;
}

function resolveZipPath(baseDir, relPath) {
  let decoded = relPath || "";
  try {
    decoded = decodeURIComponent(decoded);
  } catch (_) {}
  const cleanRel = decoded.split("#")[0].split("?")[0].trim();
  if (!cleanRel) return "";
  const combined = baseDir ? `${baseDir}/${cleanRel}` : cleanRel;
  const parts = [];
  for (const seg of combined.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return parts.join("/");
}

function isImagePath(path) {
  return /\.(jpe?g|png|gif|webp|avif|svg)$/i.test(path || "");
}

function isBackCoverPath(path) {
  return /(back[-_]?cover|rear[-_]?cover)/i.test(path || "");
}

function extractPageImageSrcs(doc) {
  const srcs = [];

  for (const img of doc.querySelectorAll("img")) {
    const s = img.getAttribute("src");
    if (s) srcs.push(s);
  }

  for (const svgImg of doc.querySelectorAll("image")) {
    const s =
      svgImg.getAttribute("href") ||
      svgImg.getAttribute("xlink:href") ||
      svgImg.getAttributeNS("http://www.w3.org/1999/xlink", "href");
    if (s) srcs.push(s);
  }

  return srcs;
}

function findZipEntry(zip, ...candidates) {
  for (const c of candidates) {
    if (!c) continue;
    const exact = zip.file(c);
    if (exact && !exact.dir) return { path: c, file: exact };

    const lower = c.toLowerCase();
    const matchedKey = Object.keys(zip.files).find(
      (k) => !zip.files[k].dir && k.toLowerCase() === lower
    );
    if (matchedKey) return { path: matchedKey, file: zip.files[matchedKey] };
  }
  return null;
}

async function extractCoverDataUrl(epubMeta, state) {
  const epubNoteId = epubMeta.noteId;
  if (state.coverCache.has(epubNoteId)) {
    return state.coverCache.get(epubNoteId);
  }
  if (state.inflightCovers.has(epubNoteId)) {
    return state.inflightCovers.get(epubNoteId);
  }

  const promise = (async () => {
    try {
      const JSZip = await ensureJSZip();

      let buffer = null;
      if (epubMeta.type === "file") {
        const urls = [
          `api/notes/${encodeURIComponent(epubNoteId)}/download`,
          `api/notes/${encodeURIComponent(epubNoteId)}/blob`
        ];
        for (const u of urls) {
          const resp = await fetch(u).catch(() => null);
          if (resp && resp.ok) {
            const buf = await resp.arrayBuffer();
            if (isZipBuffer(buf)) {
              buffer = buf;
              break;
            }
          }
        }
      } else {
        const attachments = await fetchNoteAttachments(epubNoteId);
        const att =
          attachments.find(
            (a) =>
              (a.title || "").toLowerCase().includes(".epub") || a.mime === "application/epub+zip"
          ) || attachments[0];

        if (att) {
          const attId = encodeURIComponent(att.attachmentId);
          const safeTitle = encodeURIComponent(att.title || "book.epub");
          const urls = [
            `api/attachments/${attId}/download`,
            `api/attachments/${attId}/blob`,
            `api/attachments/${attId}/${safeTitle}`
          ];
          for (const u of urls) {
            const resp = await fetch(u).catch(() => null);
            if (resp && resp.ok) {
              const buf = await resp.arrayBuffer();
              if (isZipBuffer(buf)) {
                buffer = buf;
                break;
              }
            }
          }
        }
      }

      if (!buffer) {
        setBoundedCache(state.coverCache, epubNoteId, null);
        return null;
      }

      const zip = await JSZip.loadAsync(buffer);
      const parser = new DOMParser();

      const containerEntry = findZipEntry(zip, "META-INF/container.xml");
      if (!containerEntry) {
        setBoundedCache(state.coverCache, epubNoteId, null);
        return null;
      }

      const containerXml = await containerEntry.file.async("string");
      const containerDoc = parser.parseFromString(containerXml, "application/xml");
      const rootfile = containerDoc.querySelector("rootfile");
      const rawOpfPath = rootfile ? rootfile.getAttribute("full-path") : null;
      const opfEntry = findZipEntry(zip, rawOpfPath, resolveZipPath("", rawOpfPath));

      if (!opfEntry) {
        setBoundedCache(state.coverCache, epubNoteId, null);
        return null;
      }

      const opfPath = opfEntry.path;
      const opfDir = opfPath.includes("/") ? opfPath.substring(0, opfPath.lastIndexOf("/")) : "";
      const opfXml = await opfEntry.file.async("string");
      const opfDoc = parser.parseFromString(opfXml, "application/xml");

      const items = [...opfDoc.querySelectorAll("manifest > item")];
      const itemById = new Map(items.map((el) => [el.getAttribute("id"), el]));

      let coverItem = items.find((el) =>
        (el.getAttribute("properties") || "").split(/\s+/).includes("cover-image")
      );

      if (!coverItem) {
        const coverMeta = opfDoc.querySelector('metadata > meta[name="cover"]');
        const coverId = coverMeta ? coverMeta.getAttribute("content") : null;
        if (coverId) {
          coverItem = itemById.get(coverId) || null;
        }
      }

      if (!coverItem) {
        coverItem =
          items.find((el) => {
            const mediaType = el.getAttribute("media-type") || "";
            const href = el.getAttribute("href") || "";
            const id = el.getAttribute("id") || "";
            const resolved = resolveZipPath(opfDir, href);
            return (
              (mediaType.startsWith("image/") || isImagePath(resolved)) &&
              !isBackCoverPath(resolved) &&
              (/cover/i.test(id) || /cover/i.test(href))
            );
          }) || null;
      }

      let resolvedEntry = null;
      let mimeType = null;

      if (coverItem) {
        const rawHref = coverItem.getAttribute("href") || "";
        mimeType = coverItem.getAttribute("media-type") || null;
        const resolved = resolveZipPath(opfDir, rawHref);
        resolvedEntry = findZipEntry(zip, resolved, rawHref);
      }

      if (!resolvedEntry) {
        const firstSpineIdref = opfDoc.querySelector("spine > itemref")?.getAttribute("idref");
        if (firstSpineIdref) {
          const spineItem = itemById.get(firstSpineIdref);
          const spineHref = spineItem?.getAttribute("href");
          if (spineHref) {
            const docPath = resolveZipPath(opfDir, spineHref);
            const docDir = docPath.includes("/") ? docPath.slice(0, docPath.lastIndexOf("/")) : "";
            const docEntry = findZipEntry(zip, docPath, spineHref);
            if (docEntry) {
              const htmlText = await docEntry.file.async("string");
              const pageDoc = parser.parseFromString(
                htmlText,
                docPath.toLowerCase().endsWith(".xhtml") ? "application/xhtml+xml" : "text/html"
              );
              for (const rawSrc of extractPageImageSrcs(pageDoc)) {
                const imgPath = resolveZipPath(docDir, rawSrc);
                const candidateEntry = findZipEntry(zip, imgPath, rawSrc);
                if (
                  candidateEntry &&
                  isImagePath(candidateEntry.path) &&
                  !isBackCoverPath(candidateEntry.path)
                ) {
                  resolvedEntry = candidateEntry;
                  break;
                }
              }
            }
          }
        }
      }

      if (!resolvedEntry) {
        setBoundedCache(state.coverCache, epubNoteId, null);
        return null;
      }

      const lowerPath = resolvedEntry.path.toLowerCase();
      if (!mimeType || mimeType === "application/octet-stream") {
        if (lowerPath.endsWith(".png")) mimeType = "image/png";
        else if (lowerPath.endsWith(".gif")) mimeType = "image/gif";
        else if (lowerPath.endsWith(".webp")) mimeType = "image/webp";
        else if (lowerPath.endsWith(".svg")) mimeType = "image/svg+xml";
        else mimeType = "image/jpeg";
      }

      const base64 = await resolvedEntry.file.async("base64");
      const dataUrl = `data:${mimeType};base64,${base64}`;
      setBoundedCache(state.coverCache, epubNoteId, dataUrl);
      return dataUrl;
    } catch (err) {
      console.warn(`[EPUB Cover] Failed for ${epubNoteId}:`, err);
      setBoundedCache(state.coverCache, epubNoteId, null);
      return null;
    } finally {
      state.inflightCovers.delete(epubNoteId);
    }
  })();

  state.inflightCovers.set(epubNoteId, promise);
  return promise;
}

function getCardContentContainer(card) {
  if (card.matches(".tn-card-frame.note-book-card")) {
    return card.querySelector(".note-book-content");
  }
  if (card.matches(".grid-stack-item")) {
    return card.querySelector(".grid-stack-item-content.dashboard-widget");
  }
  return card.querySelector(".note-book-content, .grid-stack-item-content.dashboard-widget");
}

function getCardTitle(card) {
  const titleEl = card.querySelector(".note-book-title, .dashboard-widget-header a, .dashboard-widget-header");
  return (titleEl?.textContent || "").trim();
}

function applyCoverToCard(card, src, alt) {
  ensureCoverStyles();

  const contentBox = getCardContentContainer(card);
  if (!contentBox) return;

  card.dataset.epubHasCover = "1";

  const footer = contentBox.querySelector(".file-footer");
  if (footer && footer.parentElement !== contentBox) {
    contentBox.appendChild(footer);
  }

  let host = contentBox.querySelector(':scope > [data-epub-cover-host="1"]');
  if (!host) {
    host = document.createElement("div");
    host.dataset.epubCoverHost = "1";
  }

  let img = host.querySelector("img");
  if (!img) {
    img = document.createElement("img");
    host.appendChild(img);
  }

  if (img.src !== src) img.src = src;
  if (img.alt !== alt) img.alt = alt;

  const directFooter = contentBox.querySelector(":scope > .file-footer");
  if (directFooter) {
    if (host.parentElement !== contentBox || host.nextElementSibling !== directFooter) {
      contentBox.insertBefore(host, directFooter);
    }
  } else if (host.parentElement !== contentBox) {
    contentBox.appendChild(host);
  }
}

function getCandidateEpubCards() {
  const rawCards = [
    ...document.querySelectorAll(".tn-card-frame.note-book-card, .grid-stack-item[data-note-id]")
  ];
  return rawCards.filter((card) => getCardTitle(card).toLowerCase().includes(".epub"));
}

async function enhanceEpubCards(state) {
  if (state.busy) {
    state.rerunNeeded = true;
    return;
  }

  const allEpubCards = getCandidateEpubCards();
  if (allEpubCards.length === 0) return;

  state.busy = true;
  state.rerunNeeded = false;

  try {
    const uncachedCards = [];

    for (const card of allEpubCards) {
      const fileName = getCardTitle(card);
      const cardNoteId = card.dataset.noteId;
      if (!cardNoteId) continue;

      if (state.coverCache.has(cardNoteId)) {
        const cachedUrl = state.coverCache.get(cardNoteId);
        if (cachedUrl) {
          applyCoverToCard(card, cachedUrl, fileName);
        }
      } else if (card.dataset.epubChecked !== "1") {
        uncachedCards.push(card);
      }
    }

    for (const card of uncachedCards) {
      const fileName = getCardTitle(card);
      const cardNoteId = card.dataset.noteId;
      if (!cardNoteId) continue;

      card.dataset.epubChecked = "1";
      const noteMeta = await fetchNoteJson(cardNoteId);
      const dataUrl = await extractCoverDataUrl(
        { noteId: cardNoteId, type: noteMeta?.type || "note" },
        state
      );

      if (dataUrl) {
        applyCoverToCard(card, dataUrl, fileName);
      }
    }
  } finally {
    state.busy = false;
    if (state.rerunNeeded) {
      state.rerunNeeded = false;
      setTimeout(() => enhanceEpubCards(state).catch(() => {}), 120);
    }
  }
}

function initEpubCoverWatcher() {
  if (widgetState) return widgetState;

  const state = {
    busy: false,
    rerunNeeded: false,
    coverCache: loadPersistedCache(),
    inflightCovers: new Map(),
    timer: null
  };

  const schedule = () => {
    clearTimeout(state.timer);
    state.timer = setTimeout(() => {
      enhanceEpubCards(state).catch((err) => console.warn("[EPUB Cover]", err));
    }, 120);
  };

  const observer = new MutationObserver(() => {
    if (document.querySelector(".tn-card-frame.note-book-card, .grid-stack-item[data-note-id]")) {
      schedule();
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("hashchange", schedule);
  schedule();

  widgetState = state;
  return state;
}

export default defineWidget({
  parent: "center-pane",
  render: () => {
    initEpubCoverWatcher();
    return null;
  }
});