/* Interactive supply-and-demand toy. All units are made up: the point is the
   direction things move in, not the numbers. Curves are straight lines:
     demand: price = demandLevel - DEMAND_SLOPE * quantity
     supply: price = supplyFloor + SUPPLY_SLOPE * quantity */
(() => {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const VIEW = { width: 560, height: 380 };
  const PLOT = { left: 36, right: 544, top: 16, bottom: 340 };
  const MAX_QUANTITY = 100;
  const MAX_PRICE = 180;
  const DEMAND_SLOPE = 0.9;
  const SUPPLY_SLOPE = 0.9;
  const HARDEST_SUPPLY_FLOOR = 85;
  const DEFAULT_DEMAND = 95;
  const MAX_DEMAND = 178;
  const PRESETS = [
    { label: "Experts prove it by hand", ease: 0, demand: DEFAULT_DEMAND },
    { label: "LLMs write the proofs", ease: 90, demand: DEFAULT_DEMAND },
    // Enough new demand to bring the price back to where it started.
    { label: "The Jevons paradox kicks in", ease: 90, demand: 172 },
  ];
  const ANIMATION_MS = 700;
  const LABEL_BELOW = 24; // from the end of a line to a label under it

  const toX = (q) => PLOT.left + (q / MAX_QUANTITY) * (PLOT.right - PLOT.left);
  const toY = (p) => PLOT.bottom - (p / MAX_PRICE) * (PLOT.bottom - PLOT.top);
  const supplyFloor = (ease) => HARDEST_SUPPLY_FLOOR * (1 - ease / 100);

  function equilibrium(ease, demand) {
    const quantity = (demand - supplyFloor(ease)) / (DEMAND_SLOPE + SUPPLY_SLOPE);
    return quantity > 0 ? { quantity, price: demand - DEMAND_SLOPE * quantity } : null;
  }

  const BASELINE = equilibrium(0, DEFAULT_DEMAND);

  function svgEl(name, attrs, parent, text) {
    const el = document.createElementNS(SVG_NS, name);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    if (text) el.textContent = text;
    parent.append(el);
    return el;
  }

  function htmlEl(name, props, parent) {
    const el = Object.assign(document.createElement(name), props);
    parent.append(el);
    return el;
  }

  // Endpoints of price = intercept + slope * quantity, clipped at price zero.
  function lineEnds(intercept, slope) {
    const end = slope < 0 ? Math.min(MAX_QUANTITY, -intercept / slope) : MAX_QUANTITY;
    return { x1: toX(0), y1: toY(intercept), x2: toX(end), y2: toY(intercept + slope * end) };
  }

  function setAttrs(el, attrs) {
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  }

  // A rounded number with its exact calculation, like the z shortcode makes.
  function zequal(shown, math) {
    const span = document.createElement("span");
    span.className = "zequal";
    span.tabIndex = 0;
    span.innerHTML = `<sup>Z</sup>${shown}<template><math display="block">${math}</math></template>`;
    return span;
  }

  const fraction = (top, bottom) =>
    `<mfrac><mn>${top.toFixed(1)}</mn><mn>${bottom.toFixed(1)}</mn></mfrac>`;

  // "≈ shown", with a small z over the sign.
  const roundsTo = (shown) =>
    `<mover><mo>≈</mo><mi>z</mi></mover><mn>${shown}</mn>`;

  // The readout, as text and rounded numbers ("zequals", one digit each).
  function describe(point) {
    if (!point) {
      return ["No deal. Even the cheapest proof costs more than anyone will pay, so nothing gets verified."];
    }
    const change = (point.price / BASELINE.price - 1) * 100;
    const rounded = Math.round(change / 10) * 10;
    const times = point.quantity / BASELINE.quantity;
    if (rounded === 0 && Math.abs(times - 1) < 0.05) {
      return ["Starting point: the price is very high, and very little verified software gets made."];
    }
    const price = rounded === 0 ? ["about the same"] : [
      zequal(`${Math.abs(rounded)}%`, `${fraction(point.price, BASELINE.price)}<mo>\u2212</mo><mn>1</mn><mo>=</mo><mn>${change.toFixed(1).replace("-", "\u2212")}%</mn>${roundsTo(`${rounded}%`.replace("-", "\u2212"))}`),
      rounded < 0 ? " lower" : " higher",
    ];
    return [
      "Compared with the starting point, the price is ", ...price, ", and there is ",
      zequal(`${Number(times.toPrecision(1))}×`, `${fraction(point.quantity, BASELINE.quantity)}<mo>=</mo><mn>${times.toFixed(2)}</mn>${roundsTo(Number(times.toPrecision(1)))}`),
      " as much verified software.",
    ];
  }

  function slider(parent, text, className, min, max, value) {
    const label = htmlEl("label", { textContent: text }, parent);
    const input = htmlEl("input", { type: "range", className }, label);
    Object.assign(input, { min, max, step: 1, value });
    return input;
  }

  function build(root) {
    root.replaceChildren();
    const svg = svgEl("svg", {
      viewBox: `0 0 ${VIEW.width} ${VIEW.height}`,
      role: "img",
      "aria-label": "Supply and demand curves for formally verified software. The result is described in text below.",
    }, root);
    svgEl("path", { class: "sd-axis", fill: "none", d: `M${PLOT.left} ${PLOT.top}V${PLOT.bottom}H${PLOT.right}` }, svg);
    svgEl("text", { x: (PLOT.left + PLOT.right) / 2, y: 368, "text-anchor": "middle" }, svg, "Quantity of verified software the market supplies →");
    svgEl("text", { transform: `translate(20 ${(PLOT.top + PLOT.bottom) / 2}) rotate(-90)`, "text-anchor": "middle" }, svg, "Price →");
    svgEl("line", { class: "sd-ghost", ...lineEnds(HARDEST_SUPPLY_FLOOR, SUPPLY_SLOPE) }, svg);
    svgEl("line", { class: "sd-ghost sd-ghost-demand", ...lineEnds(DEFAULT_DEMAND, -DEMAND_SLOPE) }, svg);
    const guide = svgEl("path", { class: "sd-guide" }, svg);
    const demandLine = svgEl("line", { class: "sd-demand" }, svg);
    const supplyLine = svgEl("line", { class: "sd-supply" }, svg);
    const demandLabel = svgEl("text", { "text-anchor": "end" }, svg, "Demand");
    const supplyLabel = svgEl("text", { "text-anchor": "end", x: PLOT.right }, svg, "Supply");
    const dot = svgEl("circle", { class: "sd-point", r: 7 }, svg);

    const result = htmlEl("p", { className: "sd-result" }, root);
    result.setAttribute("aria-live", "polite");
    const controls = htmlEl("div", { className: "sd-controls" }, root);
    const presets = htmlEl("div", { className: "sd-presets" }, controls);
    const easeInput = slider(controls, "How easy is it to write a proof?", "sd-supply-input", 0, 100, 0);
    const demandInput = slider(controls, "How badly do people want one?", "sd-demand-input", 50, MAX_DEMAND, DEFAULT_DEMAND);
    htmlEl("figcaption", { textContent: "A toy with made-up units. The dotted lines are where supply and demand started." }, root);

    let frame = 0;
    const buttons = PRESETS.map((preset) => {
      const button = htmlEl("button", { type: "button", textContent: preset.label }, presets);
      button.addEventListener("click", () => moveTo(preset));
      return button;
    });

    function render() {
      const ease = Number(easeInput.value);
      const demand = Number(demandInput.value);
      const floor = supplyFloor(ease);
      const demandEnds = lineEnds(demand, -DEMAND_SLOPE);
      const supplyEnds = lineEnds(floor, SUPPLY_SLOPE);
      setAttrs(demandLine, demandEnds);
      setAttrs(supplyLine, supplyEnds);
      // Keep each label on the outer side of its line, so they never collide.
      const supplyOnTop = supplyEnds.y2 < demandEnds.y2;
      const roomBelow = demandEnds.y2 + LABEL_BELOW < PLOT.bottom;
      setAttrs(demandLabel, {
        x: Math.min(demandEnds.x2 + 8, PLOT.right),
        y: demandEnds.y2 + (supplyOnTop && roomBelow ? LABEL_BELOW : -46),
      });
      setAttrs(supplyLabel, { y: supplyEnds.y2 + (supplyOnTop ? -8 : LABEL_BELOW + 8) });

      const point = equilibrium(ease, demand);
      dot.style.display = guide.style.display = point ? "" : "none";
      if (point) {
        const x = toX(point.quantity);
        const y = toY(point.price);
        setAttrs(dot, { cx: x, cy: y });
        guide.setAttribute("d", `M${PLOT.left} ${y}H${x}V${PLOT.bottom}`);
      }
      buttons.forEach((button, i) => {
        const active = ease === PRESETS[i].ease && demand === PRESETS[i].demand;
        button.setAttribute("aria-pressed", String(active));
      });
      return point;
    }

    function settle() {
      result.replaceChildren(...describe(render()));
    }

    function moveTo(target) {
      cancelAnimationFrame(frame);
      const from = Number(easeInput.value);
      const fromDemand = Number(demandInput.value);
      const start = performance.now();
      const duration = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ANIMATION_MS;
      const step = (now) => {
        const t = duration === 0 ? 1 : Math.min(1, Math.max(0, (now - start) / duration));
        const eased = 1 - (1 - t) ** 3;
        easeInput.value = from + (target.ease - from) * eased;
        demandInput.value = fromDemand + (target.demand - fromDemand) * eased;
        if (t < 1) {
          render();
          frame = requestAnimationFrame(step);
        } else {
          settle();
        }
      };
      frame = requestAnimationFrame(step);
    }

    for (const input of [easeInput, demandInput]) {
      input.addEventListener("input", () => {
        cancelAnimationFrame(frame);
        settle();
      });
    }
    settle();
  }

  document.querySelectorAll("[data-supply-demand]").forEach((root) => {
    if (root.dataset.ready) return;
    root.dataset.ready = "true";
    build(root);
  });
})();
