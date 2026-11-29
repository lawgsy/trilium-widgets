import {
    defineWidget,
    useActiveNoteContext,
    useEffect,
    useRef,
    useState,
} from "trilium:preact";

// REPLACE THESE TWO IDs WITH THE NOTE IDs OF YOUR IMPORTED FILES:
const JSZIP_NOTE_ID = "REPLACE_THIS_WITH_JSZIP_NOTE_ID"; // Replace with the actual note ID containing JSZip code, leave the quotes in place
const EPUBJS_NOTE_ID = "REPLACE_THIS_WITH_EPUBJS_NOTE_ID"; // Replace with the actual note ID containing ePub.js code, leave the quotes in place

const BTN_NAV_LIST = [
    { name: "first", title: "First Page", icon: "⏮" },
    { name: "prev", title: "Previous Page", icon: "◀" },
    { name: "next", title: "Next Page", icon: "▶" },
    { name: "last", title: "Last Page", icon: "⏭" },
];

const BTN_TEXT_LIST = [
    { name: "spread-toggle", title: "Toggle Single / Two-Page Spread", icon: "📖" },
    { name: "justify-toggle", title: "Toggle Justified Text", icon: "☰" },
    { name: "font-dec", title: "Decrease Font", icon: "A-" },
    { name: "font-inc", title: "Increase Font", icon: "A+" },
];

const BTN_FIND_LIST = [
    { name: "btn", title: "Search", icon: "🔍" },
    { name: "prev", title: "Previous match (Shift+Enter)", icon: "▲" },
    { name: "next", title: "Next match (Enter)", icon: "▼" },
    { name: "clear", title: "Clear search (Esc)", icon: "✕" },
];

async function loadLocalNoteScript(noteId) {
    const res = await fetch(`api/notes/${noteId}/download`);
    if (!res.ok) throw new Error(`Failed to fetch script note ${noteId}`);
    const code = await res.text();
    (0, eval)(code);
}

async function ensureEpubLibs() {
    if (!window.JSZip) await loadLocalNoteScript(JSZIP_NOTE_ID);
    if (!window.ePub) await loadLocalNoteScript(EPUBJS_NOTE_ID);
}

function flattenToc(items, result = []) {
    if (!items) return result;
    for (const item of items) {
        result.push({
            label: (item.label || "").trim(),
            href: item.href || "",
            baseHref: (item.href || "").split("#").at(0),
        });
        if (item.subitems && item.subitems.length > 0) {
            flattenToc(item.subitems, result);
        }
    }
    return result;
}

function isEpubNote(note) {
    if (!note) return false;
    const isEpubFile =
        note.type === "file" &&
        (note.mime === "application/epub+zip" ||
            (note.title && note.title.toLowerCase().endsWith(".epub")));
    const hasReaderLabel =
        typeof note.hasLabel === "function" && note.hasLabel("epubReader");
    return Boolean(isEpubFile || hasReaderLabel);
}

function toggleNativePreview(show) {
    const split = document.querySelector(".note-split.active") || document;
    const nativeContainer = split.querySelector(".scrolling-container");
    if (nativeContainer) {
        nativeContainer.style.display = show ? "" : "none";
    }
}

export default defineWidget({
    parent: "note-detail-pane",
    position: 5,
    render() {
        const { note } = useActiveNoteContext();
        const enabled = isEpubNote(note);

        const containerRef = useRef(null);
        const viewerRef = useRef(null);
        const tocRef = useRef(null);
        const pageInputRef = useRef(null);
        const searchInputRef = useRef(null);
        const pageJumpTimerRef = useRef(null);

        const [tocItems, setTocItems] = useState([]);
        const [selectedToc, setSelectedToc] = useState("");
        const [pageInputVal, setPageInputVal] = useState("");
        const [totalPageCount, setTotalPageCount] = useState(0);
        const [pctText, setPctText] = useState("");
        const [searchQuery, setSearchQuery] = useState("");
        const [searchCount, setSearchCount] = useState("");
        const [statusText, setStatusText] = useState("");
        const [bookTitle, setBookTitle] = useState("");
        const [chapterTitle, setChapterTitle] = useState("");
        const [spreadMode, setSpreadMode] = useState("auto");
        const [justifyText, setJustifyText] = useState(false);

        const stateRef = useRef({
            fontSize: 100,
            spreadMode: "auto",
            justifyText: false,
            book: null,
            rendition: null,
            saveTimeout: null,
            tocMap: [],
            locationsReady: false,
            totalPageCount: 0,
            isTurning: false,
            lastSearchQuery: "",
            searchResults: [],
            searchIndex: -1,
        });

        stateRef.current.spreadMode = spreadMode;
        stateRef.current.justifyText = justifyText;

        const applyLayoutSize = () => {
            const viewerEl = viewerRef.current;
            const st = stateRef.current;
            if (!viewerEl) return;

            if (st.spreadMode === "none") {
                viewerEl.style.maxWidth = "760px";
                viewerEl.style.margin = "0 auto";
            } else {
                viewerEl.style.maxWidth = "100%";
                viewerEl.style.margin = "0";
            }

            if (st.rendition && viewerEl.clientWidth > 0 && viewerEl.clientHeight > 0) {
                try {
                    st.rendition.resize(viewerEl.clientWidth, viewerEl.clientHeight);
                } catch (e) {}
            }
        };

        const updatePageAndPercent = (location) => {
            const st = stateRef.current;
            if (!location || !location.start) return;
            const cfi = location.start.cfi;

            const disp = location.start.displayed;
            const chPageInfo =
                disp && disp.page && disp.total
                    ? ` • Ch. ${disp.page}/${disp.total}`
                    : "";

            if (!st.locationsReady || !st.book || st.totalPageCount <= 0) {
                setPctText(chPageInfo ? `(${chPageInfo.slice(3)})` : "");
                return;
            }

            const locIdx = st.book.locations.locationFromCfi(cfi);
            if (typeof locIdx === "number" && locIdx >= 0) {
                const currentPage = Math.min(st.totalPageCount, locIdx + 1);
                setPageInputVal(String(currentPage));
                const pct = Math.round((currentPage / st.totalPageCount) * 100);
                setPctText(`(${pct}%${chPageInfo})`);
            }
        };

        const regenerateLocations = () => {
            const st = stateRef.current;
            if (!st.book) return;

            if (st.book.locations) {
                st.book.locations._locations = [];
                st.book.locations.total = 0;
            }

            const viewerEl = viewerRef.current;
            const w = (viewerEl && viewerEl.clientWidth) || 900;
            const h = (viewerEl && viewerEl.clientHeight) || 600;
            const isTwoPage = st.spreadMode !== "none" && w >= 800;

            const fontScale = st.fontSize / 100;
            const charsPerScreen = Math.max(
                600,
                Math.round(((w * h) / (isTwoPage ? 210 : 225)) / (fontScale * fontScale))
            );

            st.book.locations.generate(charsPerScreen).then(() => {
                if (!st.book) return;
                const total = st.book.locations.length();
                st.locationsReady = true;
                st.totalPageCount = total;
                setTotalPageCount(total);

                const currentLoc = st.rendition && st.rendition.currentLocation();
                if (currentLoc && currentLoc.start) {
                    updatePageAndPercent(currentLoc);
                }
            });
        };

        const applyThemeToDoc = (doc) => {
            if (!doc || !doc.head) return;
            const styles = getComputedStyle(document.body);
            const bg = styles.getPropertyValue("--main-background-color").trim() || "#ffffff";
            const fg = styles.getPropertyValue("--main-text-color").trim() || "#111111";
            const link = styles.getPropertyValue("--link-color").trim() || "#0066cc";

            let styleEl = doc.getElementById("trilium-epub-theme-override");
            if (!styleEl) {
                styleEl = doc.createElement("style");
                styleEl.id = "trilium-epub-theme-override";
                doc.head.appendChild(styleEl);
            }

            styleEl.textContent = `
html, body {
  background-color: ${bg} !important;
  color: ${fg} !important;
  font-family: inherit;
  line-height: 1.6;
}
body, body *:not(a):not(a *) {
  color: ${fg} !important;
  background-color: transparent !important;
}
a, a:link, a:visited, a * {
  color: ${link} !important;
}

${
    stateRef.current.justifyText
        ? "p, div, li, blockquote { text-align: justify !important; hyphens: auto; }"
        : ""
}
            `;
        };

        const syncTheme = () => {
            const rendition = stateRef.current.rendition;
            if (!rendition) return;
            rendition.getContents().forEach((contents) => {
                if (contents && contents.document) {
                    applyThemeToDoc(contents.document);
                }
            });
        };

        const prevPage = () => {
            const st = stateRef.current;
            if (!st.rendition || st.isTurning) return;
            st.isTurning = true;
            st.rendition.prev().finally(() => {
                setTimeout(() => {
                    st.isTurning = false;
                }, 220);
            });
        };

        const nextPage = () => {
            const st = stateRef.current;
            if (!st.rendition || st.isTurning) return;
            st.isTurning = true;
            st.rendition.next().finally(() => {
                setTimeout(() => {
                    st.isTurning = false;
                }, 220);
            });
        };

        const goToFirstPage = () => {
            const st = stateRef.current;
            if (!st.rendition || !st.book) return;
            if (st.locationsReady && st.book.locations.length() > 0) {
                st.rendition.display(st.book.locations.cfiFromLocation(0));
            } else {
                st.rendition.display(0);
            }
        };

        const goToLastPage = () => {
            const st = stateRef.current;
            if (!st.rendition || !st.book) return;
            if (st.locationsReady && st.book.locations.length() > 0) {
                const lastIdx = st.book.locations.length() - 1;
                st.rendition.display(st.book.locations.cfiFromLocation(lastIdx));
            } else if (st.book.spine && st.book.spine.last()) {
                st.rendition.display(st.book.spine.last().href);
            }
        };

        const changeFontSize = (delta) => {
            const st = stateRef.current;
            if (!st.rendition) return;
            st.fontSize = Math.max(60, Math.min(200, st.fontSize + delta));
            st.rendition.themes.fontSize(`${st.fontSize}%`);
            regenerateLocations();
        };

        const jumpToPage = (pageNum) => {
            const st = stateRef.current;
            if (!st.rendition || !st.book || !st.locationsReady || isNaN(pageNum)) return;
            const total = st.book.locations.length();
            const clamped = Math.max(1, Math.min(total, pageNum));
            const cfi = st.book.locations.cfiFromLocation(clamped - 1);
            if (cfi) st.rendition.display(cfi);
        };

        const clearDomHighlights = () => {
            const rendition = stateRef.current.rendition;
            if (!rendition) return;
            rendition.getContents().forEach((contents) => {
                const win = contents && contents.window;
                if (win && win.CSS && win.CSS.highlights) {
                    win.CSS.highlights.delete("trilium-epub-search");
                    win.CSS.highlights.delete("trilium-epub-search-active");
                }
            });
        };

        const clearSearch = () => {
            const st = stateRef.current;
            setSearchQuery("");
            setSearchCount("");
            st.lastSearchQuery = "";
            st.searchResults = [];
            st.searchIndex = -1;
            clearDomHighlights();
        };

        const highlightInDocument = (doc, query, activeChapterMatchIdx = -1) => {
            if (!doc || !doc.body || !query) return;
            const win = doc.defaultView;
            if (!win || !win.CSS || !win.CSS.highlights || !win.Highlight) return;

            if (!doc.getElementById("trilium-epub-hl-style")) {
                const st = doc.createElement("style");
                st.id = "trilium-epub-hl-style";
                st.textContent = [
                    "::highlight(trilium-epub-search) { background-color: #facc15; color: #111111; }",
                    "::highlight(trilium-epub-search-active) { background-color: #f97316; color: #ffffff; }",
                ].join("\n");
                doc.head.appendChild(st);
            }

            win.CSS.highlights.delete("trilium-epub-search");
            win.CSS.highlights.delete("trilium-epub-search-active");

            const lowerQuery = query.toLowerCase();
            const qLen = query.length;
            const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, null);
            const ranges = [];
            let node;

            while ((node = walker.nextNode())) {
                const parent = node.parentElement;
                if (!parent) continue;
                const tag = parent.tagName;
                if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT") continue;
                if (parent.closest('[hidden], [style*="display:none"], [style*="display: none"]')) {
                    continue;
                }

                const text = node.nodeValue;
                if (!text) continue;

                const lowerText = text.toLowerCase();
                let pos = 0;
                while ((pos = lowerText.indexOf(lowerQuery, pos)) !== -1) {
                    try {
                        const range = doc.createRange();
                        range.setStart(node, pos);
                        range.setEnd(node, pos + qLen);
                        ranges.push(range);
                    } catch (e) {}
                    pos += qLen;
                }
            }

            if (ranges.length > 0) {
                const baseHl = new win.Highlight(...ranges);
                baseHl.priority = 1;
                win.CSS.highlights.set("trilium-epub-search", baseHl);
            }

            if (activeChapterMatchIdx >= 0 && activeChapterMatchIdx < ranges.length) {
                const activeHl = new win.Highlight(ranges[activeChapterMatchIdx]);
                activeHl.priority = 2;
                win.CSS.highlights.set("trilium-epub-search-active", activeHl);
            }
        };

        const highlightAllLoadedDocs = (query) => {
            const st = stateRef.current;
            if (!st.rendition || !query) return;
            const activeMatch =
                st.searchIndex >= 0 && st.searchResults[st.searchIndex]
                    ? st.searchResults[st.searchIndex]
                    : null;

            st.rendition.getContents().forEach((contents) => {
                if (!contents || !contents.document) return;

                let targetIdx = -1;
                if (activeMatch && contents.cfiBase) {
                    const cleanBase = contents.cfiBase
                        .replace(/^epubcfi\(/, "")
                        .replace(/!?\)$/, "");
                    if (cleanBase && activeMatch.cfi && activeMatch.cfi.includes(`${cleanBase}!`)) {
                        targetIdx = activeMatch.chapterMatchIdx;
                    }
                }

                highlightInDocument(contents.document, query, targetIdx);
            });
        };

        const goToSearchResult = (idx) => {
            const st = stateRef.current;
            const match = st.searchResults[idx];
            if (!match || !st.rendition) return;

            setSearchCount(`${idx + 1}/${st.searchResults.length}`);

            st.rendition.display(match.cfi).then(() => {
                setTimeout(() => {
                    if (!st.lastSearchQuery) return;
                    highlightAllLoadedDocs(st.lastSearchQuery);

                    const contents = st.rendition && st.rendition.getContents()[0];
                    const win = contents && contents.window;
                    const activeHl =
                        win &&
                        win.CSS &&
                        win.CSS.highlights &&
                        win.CSS.highlights.get("trilium-epub-search-active");
                    if (activeHl) {
                        const firstRange = activeHl.values().next().value;
                        if (firstRange) {
                            const rect = firstRange.getBoundingClientRect();
                            const viewWidth =
                                win.innerWidth ||
                                (viewerRef.current && viewerRef.current.clientWidth) ||
                                800;
                            if (rect.left >= viewWidth - 10) {
                                st.rendition.next();
                            }
                        }
                    }
                }, 80);
            });
        };

        const runSearch = async (direction = 1) => {
            const st = stateRef.current;
            if (!st.book || !st.rendition) return;
            const query = searchQuery.trim();
            if (!query) {
                clearSearch();
                return;
            }

            if (query === st.lastSearchQuery && st.searchResults.length > 0) {
                const len = st.searchResults.length;
                st.searchIndex = (st.searchIndex + direction + len) % len;
                goToSearchResult(st.searchIndex);
                return;
            }

            st.lastSearchQuery = query;
            st.searchResults = [];
            st.searchIndex = -1;
            setSearchCount("...");

            const lowerQuery = query.toLowerCase();
            const qLen = query.length;

            try {
                const results = [];
                const spineItems = st.book.spine.spineItems;
                for (let sIdx = 0; sIdx < spineItems.length; sIdx++) {
                    const item = spineItems.at(sIdx);
                    const doc = await item.load(st.book.load.bind(st.book));
                    const body =
                        (doc && doc.body) || (item.document && item.document.body);

                    if (body) {
                        const walker = body.ownerDocument.createTreeWalker(
                            body,
                            NodeFilter.SHOW_TEXT,
                            null
                        );
                        let node;
                        let chapterMatchIdx = 0;

                        while ((node = walker.nextNode())) {
                            const parent = node.parentElement;
                            if (!parent) continue;
                            const tag = parent.tagName;
                            if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT") {
                                continue;
                            }
                            if (
                                parent.closest(
                                    '[hidden], [style*="display:none"], [style*="display: none"]'
                                )
                            ) {
                                continue;
                            }

                            const text = node.nodeValue;
                            if (!text) continue;

                            const lowerText = text.toLowerCase();
                            let pos = 0;
                            while ((pos = lowerText.indexOf(lowerQuery, pos)) !== -1) {
                                try {
                                    const range = body.ownerDocument.createRange();
                                    range.setStart(node, pos);
                                    range.setEnd(node, pos + qLen);
                                    const cfi = item.cfiFromRange(range);
                                    results.push({
                                        cfi,
                                        spineIndex: item.index,
                                        chapterMatchIdx: chapterMatchIdx++,
                                    });
                                } catch (e) {}
                                pos += qLen;
                            }
                        }
                    }
                    item.unload();
                }

                st.searchResults = results;
                if (results.length === 0) {
                    setSearchCount("0/0");
                    return;
                }

                st.searchIndex = direction >= 0 ? 0 : results.length - 1;
                goToSearchResult(st.searchIndex);
            } catch (err) {
                console.error("EPUB Search Error:", err);
                setSearchCount("Err");
            }
        };

        const handleToggleSpread = () => {
            const st = stateRef.current;
            if (!st.rendition) return;
            const nextMode = st.spreadMode === "none" ? "auto" : "none";
            st.spreadMode = nextMode;
            setSpreadMode(nextMode);
            applyLayoutSize();
            st.rendition.spread(nextMode);
            setTimeout(() => {
                applyLayoutSize();
                regenerateLocations();
            }, 60);
        };

        const handleToggleJustify = () => {
            const nextJustify = !stateRef.current.justifyText;
            stateRef.current.justifyText = nextJustify;
            setJustifyText(nextJustify);
            setTimeout(() => syncTheme(), 0);
        };

        useEffect(() => {
            if (!enabled || !note) {
                toggleNativePreview(true);
                return;
            }

            toggleNativePreview(false);
            let cancelled = false;
            const st = stateRef.current;

            if (st.book) {
                st.book.destroy();
                st.book = null;
            }
            st.rendition = null;
            st.locationsReady = false;
            st.totalPageCount = 0;
            st.tocMap = [];
            st.isTurning = false;
            st.lastSearchQuery = "";
            st.searchResults = [];
            st.searchIndex = -1;

            if (viewerRef.current) {
                viewerRef.current.innerHTML = "";
            }
            setTocItems([]);
            setSelectedToc("");
            setPageInputVal("");
            setTotalPageCount(0);
            setPctText("");
            setSearchQuery("");
            setSearchCount("");
            setBookTitle((note.title || "").replace(/\.epub$/i, ""));
            setChapterTitle("");
            setStatusText("Loading...");

            (async () => {
                try {
                    await ensureEpubLibs();
                    if (cancelled) return;

                    let fileUrl = `api/notes/${note.noteId}/download`;
                    if (note.type !== "file" && typeof note.getAttachments === "function") {
                        const attachments = await note.getAttachments();
                        const att = attachments.find(
                            (a) =>
                                (a.title && a.title.toLowerCase().endsWith(".epub")) ||
                                a.mime === "application/epub+zip"
                        );
                        if (!att) {
                            if (!cancelled) setStatusText("No .epub attachment found.");
                            return;
                        }
                        fileUrl = `api/attachments/${att.attachmentId}/download`;
                    }

                    const response = await fetch(fileUrl);
                    if (!response.ok) throw new Error(`HTTP ${response.status}`);
                    const arrayBuffer = await response.arrayBuffer();
                    if (cancelled) return;

                    const book = window.ePub(arrayBuffer, { openAs: "binary" });
                    st.book = book;
                    await book.ready;
                    if (cancelled) return;

                    const meta = await book.loaded.metadata;
                    if (meta && meta.title && !cancelled) {
                        const authorPart = meta.creator ? ` — ${meta.creator}` : "";
                        setBookTitle(`${meta.title}${authorPart}`);
                    }

                    applyLayoutSize();
                    const viewerEl = viewerRef.current;
                    if (!viewerEl) return;

                    const rendition = book.renderTo(viewerEl, {
                        width: "100%",
                        height: "100%",
                        flow: "paginated",
                        manager: "default",
                        spread: st.spreadMode,
                        allowScriptedContent: true,
                    });
                    st.rendition = rendition;

                    rendition.hooks.content.register((contents) => {
                        if (contents && contents.document) {
                            applyThemeToDoc(contents.document);

                            contents.document.querySelectorAll("img").forEach((img) => {
                                if (!img.complete) {
                                    img.addEventListener("load", () => applyLayoutSize(), {
                                        once: true,
                                    });
                                }
                            });

                            contents.document.addEventListener(
                                "keydown",
                                (e) => {
                                    if (
                                        (e.ctrlKey || e.metaKey) &&
                                        e.key.toLowerCase() === "f"
                                    ) {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        searchInputRef.current?.focus();
                                        searchInputRef.current?.select();
                                        return;
                                    }

                                    if (
                                        e.repeat ||
                                        e.altKey ||
                                        e.ctrlKey ||
                                        e.metaKey ||
                                        e.shiftKey
                                    ) {
                                        return;
                                    }
                                    if (e.key === "ArrowLeft") {
                                        e.preventDefault();
                                        prevPage();
                                    } else if (e.key === "ArrowRight") {
                                        e.preventDefault();
                                        nextPage();
                                    }
                                },
                                true
                            );
                        }
                    });

                    const nav = await book.loaded.navigation;
                    if (nav && nav.toc && !cancelled) {
                        const flat = flattenToc(nav.toc);
                        st.tocMap = flat;
                        setTocItems(flat);
                    }

                    const storageKey = `trilium-epub-cfi:${note.noteId}`;
                    let savedCfi = null;
                    try {
                        savedCfi = localStorage.getItem(storageKey);
                    } catch (e) {}

                    await rendition.display(savedCfi || undefined);
                    if (cancelled) return;
                    setStatusText("");

                    regenerateLocations();

                    rendition.on("relocated", (location) => {
                        if (cancelled) return;
                        st.isTurning = false;
                        const cfi = location.start.cfi;
                        const href = location.start.href;

                        if (href && st.tocMap.length > 0) {
                            const cleanHref = href.split("#").at(0);
                            const match = st.tocMap.find(
                                (t) =>
                                    cleanHref.endsWith(t.baseHref) ||
                                    t.baseHref.endsWith(cleanHref)
                            );
                            if (match) {
                                setChapterTitle(match.label);
                                setSelectedToc(match.href);
                            }
                        }

                        updatePageAndPercent(location);

                        if (st.lastSearchQuery) {
                            setTimeout(() => {
                                if (st.lastSearchQuery) {
                                    highlightAllLoadedDocs(st.lastSearchQuery);
                                }
                            }, 80);
                        }

                        clearTimeout(st.saveTimeout);
                        st.saveTimeout = setTimeout(() => {
                            try {
                                if (cfi) {
                                    localStorage.setItem(storageKey, cfi);
                                }
                            } catch (e) {}
                        }, 1200);
                    });
                } catch (err) {
                    console.error("EPUB Reader Error:", err);
                    if (!cancelled) {
                        setStatusText(`Error: ${err.message}`);
                    }
                }
            })();

            const onKeyDown = (e) => {
                const el = containerRef.current;
                if (!el) return;
                const activeSplit = document.querySelector(".note-split.active");
                if (!activeSplit || !activeSplit.contains(el)) return;

                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
                    e.preventDefault();
                    e.stopPropagation();
                    searchInputRef.current?.focus();
                    searchInputRef.current?.select();
                    return;
                }

                if (e.repeat) return;
                const tag = e.target && e.target.tagName;
                if (
                    tag === "INPUT" ||
                    tag === "TEXTAREA" ||
                    tag === "SELECT" ||
                    (e.target && e.target.isContentEditable)
                ) {
                    return;
                }
                if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;

                if (e.key === "ArrowLeft") {
                    e.preventDefault();
                    prevPage();
                } else if (e.key === "ArrowRight") {
                    e.preventDefault();
                    nextPage();
                }
            };

            document.addEventListener("keydown", onKeyDown, true);

            const mutationObserver = new MutationObserver(() => syncTheme());
            mutationObserver.observe(document.body, {
                attributes: true,
                attributeFilter: ["class", "style"],
            });

            let resizeTimer = null;
            const resizeObserver = new ResizeObserver(() => {
                if (!containerRef.current) return;
                clearTimeout(resizeTimer);
                resizeTimer = setTimeout(() => {
                    applyLayoutSize();
                    regenerateLocations();
                }, 180);
            });
            if (containerRef.current) {
                resizeObserver.observe(containerRef.current);
            }

            return () => {
                cancelled = true;
                document.removeEventListener("keydown", onKeyDown, true);
                mutationObserver.disconnect();
                resizeObserver.disconnect();
                if (st.saveTimeout) clearTimeout(st.saveTimeout);
                if (pageJumpTimerRef.current) clearTimeout(pageJumpTimerRef.current);
                if (st.book) {
                    st.book.destroy();
                    st.book = null;
                }
                st.rendition = null;
            };
        }, [enabled, note && note.noteId]);

        if (!enabled) return null;

        const isSpread = spreadMode !== "none";
        const activeStyle = {
            backgroundColor: "var(--main-background-color)",
            border: "1px solid var(--link-color)",
        };
        const inactiveStyle = {
            backgroundColor: "transparent",
            border: "1px solid transparent",
        };

        const handleNavClick = (name) => {
            if (name === "first") goToFirstPage();
            else if (name === "prev") prevPage();
            else if (name === "next") nextPage();
            else if (name === "last") goToLastPage();
        };

        const handleTextBtnClick = (name) => {
            if (name === "spread-toggle") handleToggleSpread();
            else if (name === "justify-toggle") handleToggleJustify();
            else if (name === "font-dec") changeFontSize(-10);
            else if (name === "font-inc") changeFontSize(10);
        };

        const handleFindBtnClick = (name) => {
            if (name === "btn" || name === "next") runSearch(1);
            else if (name === "prev") runSearch(-1);
            else if (name === "clear") clearSearch();
        };

        return (
            <div ref={containerRef} className="epub-reader-container">
                <div className="epub-toolbar">
                    <div style={{ gap: "3px" }}>
                        {BTN_NAV_LIST.map((btn) => (
                            <button
                                key={btn.name}
                                type="button"
                                className={`btn btn-sm epub-${btn.name} epub-btn`}
                                title={btn.title}
                                onClick={() => handleNavClick(btn.name)}
                            >
                                {btn.icon}
                            </button>
                        ))}
                        <select
                            ref={tocRef}
                            className="form-control form-control-sm epub-toc"
                            value={selectedToc}
                            onChange={(e) => {
                                const val = e.target.value;
                                setSelectedToc(val);
                                if (val && stateRef.current.rendition) {
                                    stateRef.current.rendition.display(val);
                                }
                            }}
                        >
                            <option value="">Table of Contents...</option>
                            {tocItems.map((ch, idx) => (
                                <option key={`${ch.href}-${idx}`} value={ch.href}>
                                    {ch.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div style={{ gap: "5px", fontSize: "0.85em" }}>
                        <span>Page</span>
                        <input
                            ref={pageInputRef}
                            type="number"
                            min="1"
                            max={totalPageCount || undefined}
                            className="form-control form-control-sm epub-page-input"
                            placeholder="-"
                            title="Jump to page"
                            value={pageInputVal}
                            onInput={(e) => {
                                const raw = e.target.value;
                                setPageInputVal(raw);
                                clearTimeout(pageJumpTimerRef.current);
                                const val = parseInt(raw, 10);
                                if (!isNaN(val) && val >= 1) {
                                    pageJumpTimerRef.current = setTimeout(() => {
                                        jumpToPage(val);
                                    }, 250);
                                }
                            }}
                        />
                        <span className="epub-total-pages">
                            {totalPageCount > 0 ? `/ ${totalPageCount}` : "/ ..."}
                        </span>
                        <span className="epub-pct" style={{ opacity: 0.8 }}>
                            {pctText}
                        </span>
                    </div>

                    <div style={{ gap: "4px" }}>
                        <div className="epub-find-box">
                            <input
                                ref={searchInputRef}
                                type="text"
                                className="epub-search-input"
                                placeholder="Find..."
                                value={searchQuery}
                                onInput={(e) => setSearchQuery(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                        e.preventDefault();
                                        runSearch(e.shiftKey ? -1 : 1);
                                    } else if (e.key === "Escape") {
                                        e.preventDefault();
                                        clearSearch();
                                    }
                                }}
                            />
                            <span className="epub-search-count">{searchCount}</span>
                            {BTN_FIND_LIST.map((btn) => (
                                <button
                                    key={btn.name}
                                    type="button"
                                    className={`epub-btn-find epub-search-${btn.name}`}
                                    title={btn.title}
                                    onClick={() => handleFindBtnClick(btn.name)}
                                >
                                    {btn.icon}
                                </button>
                            ))}
                        </div>
                        <span
                            className="epub-status"
                            style={{ fontSize: "0.78em", opacity: 0.75 }}
                        >
                            {statusText}
                        </span>
                        {BTN_TEXT_LIST.map((btn) => {
                            const isSpreadBtn = btn.name === "spread-toggle";
                            const isJustifyBtn = btn.name === "justify-toggle";
                            const btnStyle = isSpreadBtn
                                ? isSpread
                                    ? activeStyle
                                    : inactiveStyle
                                : isJustifyBtn
                                ? justifyText
                                    ? { ...activeStyle, opacity: "1" }
                                    : { ...inactiveStyle, opacity: "0.7" }
                                : undefined;

                            const btnTitle = isSpreadBtn
                                ? isSpread
                                    ? "Two-Page Spread (On)"
                                    : "Single-Page View (On)"
                                : isJustifyBtn
                                ? justifyText
                                    ? "Justify Text (On)"
                                    : "Justify Text (Off)"
                                : btn.title;

                            const btnIcon = isSpreadBtn
                                ? isSpread
                                    ? "📖"
                                    : "📄"
                                : btn.icon;

                            return (
                                <button
                                    key={btn.name}
                                    type="button"
                                    className={`btn btn-sm epub-${btn.name} epub-btn`}
                                    title={btnTitle}
                                    style={btnStyle}
                                    onClick={() => handleTextBtnClick(btn.name)}
                                >
                                    {btnIcon}
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div ref={viewerRef} className="epub-viewer" />

                <div className="epub-footer">
                    <span className="epub-book-title">{bookTitle}</span>
                    <span className="epub-chapter-title">{chapterTitle}</span>
                </div>
            </div>
        );
    },
});