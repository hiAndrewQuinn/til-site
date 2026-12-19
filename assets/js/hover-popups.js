/* Popups for footnote numbers, zequals (rounded numbers marked with a Z), dead
   links (marked with a skull), and links to my own writing, which show the
   start of the page they go to.
   On hover an empty shaded box appears at once, so you can see what the popup
   will cover; the content follows after READ_DELAY_MS. Popups stack: a footnote
   or Z inside a popup opens another on top. On touch screens, tapping a zequal
   opens it, and tapping a footnote or a link still goes there. A dead link
   opens its popup on the first tap and goes there on the second.

   Previews of other TILs are fetched on hover. andrew-quinn.me does not let
   other sites read its pages, so layouts/partials/link-previews.html copies the
   linked ones at build time and lists them in #link-previews. */
(() => {
  const READ_DELAY_MS = 500;
  const LEAVE_GRACE_MS = 250; // time to move the mouse from the trigger to the popup
  const MAX_WIDTH = 460;
  const EDGE = 12; // smallest gap to the window's edge
  const OFFSET = 8; // gap between the trigger and the popup
  const BASE_Z_INDEX = 100;
  const PREVIEW_CHARS = 3000; // roughly how much of a page to show
  const TRIGGERS = ":is(.post-content, .hover-popup) :is(a[href], .zequal)";
  const OWN_CONTENT = ".zequal, .footnote-ref, [data-dead]"; // the rest show another page
  const NOT_IN_PREVIEW = "script, style, iframe, form, .footnotes, .anchor, .toc-simple, .outline, [data-outline], .supply-demand";
  const ZEQUALS_FOOTER =
    '<sup>Z</sup> is for <a href="https://robeastaway.com/blog/introducing-zequals">zequals</a>: ' +
    "round everything to its first digit, so you can do the math in your head.";

  const layers = []; // open popups, outermost first: { trigger, box, readTimer }
  let trimTimer = 0;

  const pages = new Map(); // preview address -> promise of { doc, url }, or null if it failed
  const copies = {}; // andrew-quinn.me address -> address of the copy on this site

  const withoutSlash = (path) => path.replace(/\/+$/, "");

  function readCopies(doc) {
    const list = doc.getElementById("link-previews");
    if (list) Object.assign(copies, JSON.parse(list.textContent));
  }
  readCopies(document);

  // Where to load a link's preview from, or null if it doesn't get one.
  function previewOf(link) {
    const url = new URL(link.href, location.href);
    let address = null;
    const post = url.pathname.match(/^(?:\/til-site)?(\/posts\/[^/]+)\/?$/);
    if (post && [location.host, "til.andrew-quinn.me", "hiandrewquinn.github.io"].includes(url.host)) {
      address = `${post[1]}/`;
      if (withoutSlash(location.pathname) === post[1]) return null;
    } else if (url.host === "andrew-quinn.me") {
      address = copies[withoutSlash(url.origin + url.pathname)];
    }
    if (!address || link.closest(".hover-popup")?.pageAddress === address) return null;
    return { address, url };
  }

  function loadPage(address, pageUrl) {
    if (!pages.has(address)) {
      pages.set(address, fetch(address).then(async (response) => {
        if (!response.ok) throw new Error(`${response.status} for ${address}`);
        const doc = new DOMParser().parseFromString(await response.text(), "text/html");
        readCopies(doc);
        if (!doc.querySelector(".post-content")) throw new Error(`No post at ${address}`);
        // Relative links must keep pointing at the page they came from.
        for (const name of ["href", "src"]) {
          doc.querySelectorAll(`.post-content [${name}]`).forEach((node) => {
            node.setAttribute(name, new URL(node.getAttribute(name), pageUrl).href);
          });
        }
        return doc;
      }).catch(() => {
        pages.set(address, null); // don't try again on this visit
        return null;
      }));
    }
    return pages.get(address);
  }

  // The title and the first few paragraphs, from the linked heading if there is one.
  function previewContent(doc, url) {
    const body = document.importNode(doc.querySelector(".post-content"), true);
    const heading = url.hash && body.querySelector(`#${CSS.escape(decodeURIComponent(url.hash.slice(1)))}`);
    if (heading) {
      let block = heading;
      while (block.parentElement !== body) block = block.parentElement;
      while (body.firstChild !== block) body.firstChild.remove();
    }
    body.querySelectorAll(NOT_IN_PREVIEW).forEach((node) => node.remove());
    let length = 0;
    for (const block of [...body.children]) {
      if (length > PREVIEW_CHARS) block.remove();
      length += block.textContent.length;
    }
    body.querySelectorAll("[srcset]").forEach((node) => node.removeAttribute("srcset"));
    body.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));

    const title = document.createElement("a");
    title.className = "hover-preview-title";
    title.href = url.href;
    title.textContent = doc.querySelector(".post-title")?.textContent.trim() || url.href;
    const parts = [title, body];
    if (length > PREVIEW_CHARS) {
      const more = document.createElement("a");
      more.href = url.href;
      more.textContent = "Keep reading →";
      parts.push(more);
    }
    return parts;
  }

  const hasPopup = (trigger) => {
    if (trigger.matches(OWN_CONTENT)) return true;
    const preview = previewOf(trigger);
    return Boolean(preview) && pages.get(preview.address) !== null;
  };
  const triggerOf = (event) => {
    const trigger = event.target.closest?.(TRIGGERS);
    return trigger && hasPopup(trigger) ? trigger : null;
  };
  const isPending = (layer) => layer?.box.classList.contains("is-pending");

  // Closes every popup beyond the first `count`.
  function trimTo(count) {
    clearTimeout(trimTimer);
    while (layers.length > count) {
      const { box, readTimer } = layers.pop();
      clearTimeout(readTimer);
      box.remove();
    }
  }

  // How many popups should stay open while the pointer is on this node.
  function depthOf(node) {
    for (let i = layers.length - 1; i >= 0; i -= 1) {
      if (layers[i].box.contains(node) || layers[i].trigger.contains(node)) return i + 1;
    }
    return 0;
  }

  function trimSoon(count) {
    clearTimeout(trimTimer);
    if (count >= layers.length) return;
    // Nothing has been shown yet, so there is nothing to reach for.
    if (isPending(layers.at(-1))) trimTo(layers.length - 1);
    if (count < layers.length) trimTimer = setTimeout(() => trimTo(count), LEAVE_GRACE_MS);
  }

  function contentFor(trigger) {
    const content = document.createElement("div");
    if (trigger.matches("[data-dead]")) {
      content.textContent = `Link dead as of ${trigger.dataset.dead}`;
      return content;
    }
    if (trigger.matches(".zequal")) {
      content.append(trigger.querySelector("template").content.cloneNode(true));
      const footer = document.createElement("p");
      footer.className = "hover-popup-footer";
      footer.innerHTML = ZEQUALS_FOOTER;
      content.append(footer);
      return content;
    }
    const note = (trigger.closest(".hover-popup")?.page ?? document).getElementById(decodeURIComponent(trigger.hash.slice(1)));
    if (!note) return null;
    content.append(...[...note.childNodes].map((node) => document.importNode(node, true)));
    content.querySelectorAll(".footnote-backref").forEach((link) => link.remove());
    content.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
    return content;
  }

  function place(box, trigger) {
    // A trigger can wrap onto two lines; anchor to the first piece.
    const anchor = trigger.getClientRects()[0];
    const viewWidth = document.documentElement.clientWidth;
    const width = box.offsetWidth;
    const left = Math.min(Math.max(anchor.left - width / 2, EDGE), viewWidth - width - EDGE);

    const below = innerHeight - anchor.bottom - OFFSET - EDGE;
    const above = anchor.top - OFFSET - EDGE;
    const goesBelow = box.offsetHeight <= below || below >= above;
    box.style.maxHeight = `${goesBelow ? below : above}px`;
    const top = goesBelow ? anchor.bottom + OFFSET : anchor.top - OFFSET - box.offsetHeight;

    box.style.left = `${left + scrollX}px`;
    box.style.top = `${top + scrollY}px`;
  }

  function open(trigger) {
    clearTimeout(trimTimer);
    if (layers.some((layer) => layer.trigger === trigger)) return;
    trimTo(depthOf(trigger));
    const preview = trigger.matches(OWN_CONTENT) ? null : previewOf(trigger);
    const content = preview ? document.createElement("div") : contentFor(trigger);
    if (!content) return;

    const box = document.createElement("div");
    box.className = "hover-popup is-pending";
    box.classList.toggle("is-preview", Boolean(preview));
    // Footnotes inside a preview belong to the page being previewed.
    const parent = trigger.closest(".hover-popup");
    box.page = parent?.page;
    box.pageAddress = parent?.pageAddress;
    box.style.zIndex = BASE_Z_INDEX + layers.length;
    // Limit the size before adding the box: if the page grows even for a moment,
    // phones zoom out and lose their scroll position.
    box.style.maxWidth = `${Math.min(MAX_WIDTH, document.documentElement.clientWidth - 2 * EDGE)}px`;
    box.style.left = `${scrollX}px`;
    box.style.top = `${scrollY}px`;
    box.append(content);
    document.body.append(box);
    place(box, trigger);
    const layer = { trigger, box, readTimer: 0 };
    layers.push(layer);
    const delay = new Promise((resolve) => {
      layer.readTimer = setTimeout(resolve, READ_DELAY_MS);
    });
    if (!preview) {
      delay.then(() => box.classList.remove("is-pending"));
      return;
    }
    Promise.all([loadPage(preview.address, preview.url.origin + preview.url.pathname), delay]).then(([doc]) => {
      const index = layers.indexOf(layer);
      if (index === -1) return;
      if (!doc) {
        trimTo(index);
        return;
      }
      box.page = doc;
      box.pageAddress = preview.address;
      content.replaceChildren(...previewContent(doc, preview.url));
      box.classList.remove("is-pending");
    });
  }

  // Listening on the document also covers popups and the chart's live numbers.
  document.addEventListener("pointerover", (event) => {
    if (event.pointerType === "touch") return;
    const trigger = triggerOf(event);
    if (trigger && !layers.some((layer) => layer.trigger === trigger)) open(trigger);
    else trimSoon(depthOf(event.target));
  });
  document.documentElement.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "touch") trimSoon(0);
  });
  document.addEventListener("focusin", (event) => {
    const trigger = triggerOf(event);
    if (trigger?.matches(":focus-visible")) open(trigger);
  });
  document.addEventListener("focusout", (event) => {
    if (triggerOf(event)) trimSoon(event.relatedTarget ? depthOf(event.relatedTarget) : 0);
  });
  document.addEventListener("click", (event) => {
    const trigger = triggerOf(event);
    if (!trigger) return;
    const isRead = layers.some((layer) => layer.trigger === trigger && !isPending(layer));
    if (trigger.matches("[data-dead]") && event.pointerType === "touch" && !isRead) {
      event.preventDefault();
    } else if (!trigger.matches(".zequal")) {
      trimTo(0);
      return;
    }
    open(trigger);
    layers.at(-1)?.box.classList.remove("is-pending");
  });
  addEventListener("pointerdown", (event) => {
    if (depthOf(event.target) === 0) trimTo(0);
  });
  addEventListener("keydown", (event) => {
    if (event.key === "Escape" && layers.length > 0) trimTo(layers.length - 1);
  });
  addEventListener("resize", () => trimTo(0));
})();
