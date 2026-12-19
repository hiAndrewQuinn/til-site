/* Builds the outline that follows the reader, on every post with enough in it.
   Entries come from the post's headings. For finer entries, put one of these
   right before the sentence it describes:
     <span data-o="Label"></span>
     <span data-o3="Label one level deeper"></span>
     <span data-o4="Label two levels deeper"></span>
   Styles: assets/css/extended/outline.css */
(() => {
  const content = document.querySelector(".post-content");
  if (!content || document.querySelector(".outline")) return;

  // An entry becomes current once it passes this fraction of the screen height.
  // Keep it just below the scroll-margin-top in outline.css.
  const READING_LINE = 0.35;
  const WIDE = matchMedia("(min-width: 1200px)"); // keep in step with outline.css
  const HEADINGS = ":is(h1, h2, h3, h4, h5, h6)";
  const MARKERS = `${HEADINGS}, [data-o], [data-o3], [data-o4]`;
  const MIN_ENTRIES = 3; // fewer than this is not worth an outline
  // Added by with-further-reading.html; never part of the section before it.
  const FURTHER_READING_ID = "further-reading-from-me";
  const MARKER_LEVEL = 10; // deeper than any heading
  const MAX_DEPTH = 4; // styled in outline.css
  const HIGHLIGHT_NAME = "outline-target"; // styled in outline.css
  const NUMBERED_LEVELS = 2; // deeper entries rely on indentation alone

  const el = (name, className, parent, text) => {
    const node = document.createElement(name);
    if (className) node.className = className;
    if (text) node.textContent = text;
    parent?.append(node);
    return node;
  };

  const root = el("details", "outline");
  const summary = el("summary", "", root);
  const nav = el("nav", "", root);
  nav.setAttribute("aria-label", "Outline");

  function readMarker(marker) {
    if (marker.matches(HEADINGS)) {
      const heading = marker.cloneNode(true);
      heading.querySelectorAll(".anchor, .footnote-ref").forEach((node) => node.remove());
      const level = marker.id === FURTHER_READING_ID ? 1 : Number(marker.tagName[1]);
      return { level, label: heading.textContent.trim() };
    }
    const { o, o3, o4 } = marker.dataset;
    if (o4) return { level: MARKER_LEVEL + 2, label: o4 };
    if (o3) return { level: MARKER_LEVEL + 1, label: o3 };
    return { level: MARKER_LEVEL, label: o };
  }

  const entries = [];
  // The chain of open ancestors, starting from an invisible level 0.
  const parents = [{ level: 0, item: nav, path: [], childCount: 0 }];

  for (const target of content.querySelectorAll(MARKERS)) {
    if (target.closest(".footnotes")) continue;
    const { level, label } = readMarker(target);
    while (parents.at(-1).level >= level) parents.pop();
    const parent = parents.at(-1);
    const depth = Math.min(parents.length, MAX_DEPTH);
    parent.list ||= el("ol", "", parent.item);
    parent.childCount += 1;
    const path = [...parent.path, parent.childCount];

    target.id ||= `outline-${path.join("-")}`;
    const item = el("li", "", parent.list);
    const link = el("a", "", item);
    link.href = `#${target.id}`;
    link.dataset.level = depth;
    const number = depth <= NUMBERED_LEVELS ? path.join(".") : "";
    if (number) el("span", "outline-number", link, number);
    el("span", "", link, label);

    entries.push({ target, link, label: `${number} ${label}`.trim() });
    parents.push({ level, item, path, childCount: 0 });
  }
  if (entries.length < MIN_ENTRIES) return;
  document.body.append(root);

  let current = null;
  // A clicked entry stays current until the reader scrolls on, because several
  // entries can share one line of text.
  let clicked = null;

  function entryAtReadingLine() {
    const line = innerHeight * READING_LINE;
    let found = null;
    for (const entry of entries) {
      if (entry.target.getBoundingClientRect().top > line) break;
      found = entry;
    }
    return found;
  }

  function update() {
    const next = clicked ?? entryAtReadingLine();
    if (next !== current) {
      current?.link.removeAttribute("aria-current");
      next?.link.setAttribute("aria-current", "true");
      current = next;
      showCurrent();
    }
    summary.textContent = current ? current.label : "Outline";
  }

  // The outline can be taller than the window, so keep the current entry centered.
  function showCurrent() {
    if (!root.open) return;
    if (!current) {
      nav.scrollTop = 0;
      return;
    }
    const link = current.link.getBoundingClientRect();
    const box = nav.getBoundingClientRect();
    nav.scrollTop += link.top + link.height / 2 - (box.top + box.height / 2);
  }

  // Softly marks the exact words an entry stands for: from its marker to the
  // next marker, or to the end of the paragraph.
  function highlight(entry) {
    if (!CSS.highlights) return; // older browsers simply skip this
    CSS.highlights.delete(HIGHLIGHT_NAME);
    if (!entry) return;
    const { target } = entry;
    const range = new Range();
    if (target.matches(HEADINGS)) {
      range.selectNodeContents(target);
      const anchor = target.querySelector(".anchor");
      if (anchor) range.setEndBefore(anchor);
    } else {
      const block = target.closest("p, li, blockquote");
      const next = entries[entries.indexOf(entry) + 1]?.target;
      range.setStartAfter(target);
      if (next && block.contains(next)) range.setEndBefore(next);
      else range.setEndAfter(block.lastChild);
    }
    CSS.highlights.set(HIGHLIGHT_NAME, new Highlight(range));
  }

  let queued = false;
  function queueUpdate() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      update();
    });
  }

  const matchLayout = () => { root.open = WIDE.matches; };
  WIDE.addEventListener("change", matchLayout);
  root.addEventListener("toggle", showCurrent);
  nav.addEventListener("click", (event) => {
    const link = event.target.closest("a");
    if (!link) return;
    clicked = entries.find((entry) => entry.link === link);
    highlight(clicked);
    update();
    if (!WIDE.matches) root.open = false;
  });
  for (const type of ["wheel", "touchmove", "keydown", "pointerdown"]) {
    addEventListener(type, () => { clicked = null; }, { passive: true });
  }
  // The marked words stay marked while scrolling, until a click elsewhere or Escape.
  addEventListener("pointerdown", (event) => {
    if (!root.contains(event.target)) highlight(null);
  });
  addEventListener("keydown", (event) => {
    if (event.key === "Escape") highlight(null);
  });
  addEventListener("scroll", queueUpdate, { passive: true });
  addEventListener("resize", queueUpdate);
  matchLayout();
  update();
})();
