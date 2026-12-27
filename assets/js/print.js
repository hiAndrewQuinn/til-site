(() => {
  const button = document.querySelector(".print-button");
  button.hidden = false;
  button.addEventListener("click", async () => {
    const images = [...document.querySelectorAll("main img")];
    for (const image of images) image.loading = "eager";
    await Promise.race([
      Promise.allSettled([...images.map(image => image.decode()), document.fonts.ready]),
      new Promise(resolve => setTimeout(resolve, 3000))
    ]);
    window.print();
  });

  // Keep the screen reader, outline and link previews free of print-only links.
  const article = document.querySelector(".post-single");
  if (!article) return;
  const references = document.createElement("section");
  references.className = "print-references";
  const list = document.createElement("ol");
  const urls = new Map();
  window.addEventListener("beforeprint", () => {
    if (references.isConnected) return;
    for (const link of article.querySelectorAll(".post-content a[href]")) {
      if (!/^https?:$/.test(link.protocol) || link.origin === location.origin ||
          link.closest("pre, code, .highlight") || link.textContent.trim() === link.href) continue;
      if (!urls.has(link.href)) {
        const item = document.createElement("li");
        const source = document.createElement("a");
        source.href = source.textContent = link.href;
        item.append(source);
        list.append(item);
        urls.set(link.href, urls.size + 1);
      }
      link.dataset.printRef = urls.get(link.href);
    }
    if (!urls.size) return;
    const heading = document.createElement("h2");
    heading.textContent = "References";
    references.replaceChildren(heading, list);
    article.append(references);
  });
  window.addEventListener("afterprint", () => references.remove());
})();
