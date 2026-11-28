// DealSleuth — finder logic: scoring, search, filters, sorting, rendering.
// Data lives in data.js; styling in style.css; this file is behaviour only.

import { DEALS, CHECKED_LABEL } from "./data.js";

const VERDICT_BONUS = {
  "New low": 25,
  "Strong deal": 15,
  Decent: 5,
  "Routine sale": 0,
  "Inflated anchor": -20,
};
const WEAK = new Set(["Routine sale", "Inflated anchor"]);

const money = (n) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD" });

export function discountPct(deal) {
  return Math.round((1 - deal.price / deal.usual) * 100);
}

export function dealScore(deal) {
  const raw = discountPct(deal) + (VERDICT_BONUS[deal.verdict] ?? 0);
  return Math.max(0, Math.min(100, raw));
}

const enriched = DEALS.map((d) => ({
  ...d,
  pct: discountPct(d),
  saving: Math.round((d.usual - d.price) * 100) / 100,
  score: dealScore(d),
}));

// Same product at another store, for the "also at" line on a card.
const byCompareKey = new Map();
for (const d of enriched) {
  if (!d.compareKey) continue;
  if (!byCompareKey.has(d.compareKey)) byCompareKey.set(d.compareKey, []);
  byCompareKey.get(d.compareKey).push(d);
}

const state = {
  q: "",
  category: "All",
  store: "All stores",
  minDiscount: 0,
  sort: "score",
  realOnly: false,
};

// Filters can be shared as a link: ?q=oled&cat=TVs&store=Best+Buy&discount=40&sort=saving&real=1
const params = new URLSearchParams(location.search);
if (params.get("q")) state.q = params.get("q");
if (params.get("cat")) state.category = params.get("cat");
if (params.get("store")) state.store = params.get("store");
if (params.get("discount")) state.minDiscount = Number(params.get("discount")) || 0;
if (params.get("sort") && ["score", "discount", "saving", "priceAsc", "priceDesc"].includes(params.get("sort")))
  state.sort = params.get("sort");
if (params.get("real") === "1") state.realOnly = true;

const $ = (id) => document.getElementById(id);
const grid = $("grid");
const emptyEl = $("empty");
const resultCount = $("resultCount");

const VERDICT_CLASS = {
  "New low": "new-low",
  "Strong deal": "strong",
  Decent: "decent",
  "Routine sale": "routine",
  "Inflated anchor": "inflated",
};

function verdictClass(v) {
  return VERDICT_CLASS[v] ?? v.toLowerCase().replace(/[^a-z]+/g, "-");
}

function cardHTML(d) {
  const group = byCompareKey.get(d.compareKey) ?? [];
  const others = group.filter((o) => o.id !== d.id);
  const minPrice = group.length ? Math.min(...group.map((o) => o.price)) : d.price;
  const cheapestNote =
    group.length > 1 && d.price === minPrice
      ? `<p class="compare cheapest">Lowest price of the ${group.length} stores we checked for this product.</p>`
      : "";
  const compare =
    cheapestNote +
    others
      .map((o) => {
        const diff = Math.round((o.price - d.price) * 100) / 100;
        const rel =
          diff === 0
            ? "same price"
            : diff > 0
              ? `${money(diff)} more`
              : `${money(-diff)} less`;
        return `<p class="compare">Also at <a href="${o.url}" target="_blank" rel="noopener">${o.store}</a> for ${money(o.price)} — ${rel} than here.</p>`;
      })
      .join("");
  const conditions = d.conditions
    ? `<p class="conditions"><strong>Fine print:</strong> ${d.conditions}</p>`
    : "";
  return `
  <article class="card">
    <div class="card-top">
      <span class="tile" aria-hidden="true">${d.brand.toUpperCase()}</span>
      <span class="card-cat">${d.category}</span>
      <span class="score"><b>${d.score}</b><span>deal score</span></span>
    </div>
    <span class="verdict ${verdictClass(d.verdict)}">${d.verdict}</span>
    <h2>${d.product}</h2>
    <p class="store-line">Sold by <strong>${d.store}</strong></p>
    <div class="price-row">
      <span class="price">${money(d.price)}</span>
      <span class="usual">${money(d.usual)}</span>
      <span class="off">${d.pct}% off</span>
    </div>
    <p class="save">You save ${money(d.saving)} vs the usual price</p>
    <p class="evidence"><strong>Why this verdict:</strong> ${d.evidence}</p>
    ${conditions}
    ${compare}
    <p class="meta">Checked ${d.checked} · Price read at: ${d.source}</p>
    <a class="deal-link" href="${d.url}" target="_blank" rel="noopener">View deal at ${d.store}</a>
  </article>`;
}

const SORTERS = {
  score: (a, b) => b.score - a.score || b.pct - a.pct,
  discount: (a, b) => b.pct - a.pct,
  saving: (a, b) => b.saving - a.saving,
  priceAsc: (a, b) => a.price - b.price,
  priceDesc: (a, b) => b.price - a.price,
};

function visibleDeals() {
  const q = state.q.trim().toLowerCase();
  return enriched
    .filter((d) => state.category === "All" || d.category === state.category)
    .filter((d) => state.store === "All stores" || d.store === state.store)
    .filter((d) => d.pct >= state.minDiscount)
    .filter((d) => !state.realOnly || !WEAK.has(d.verdict))
    .filter(
      (d) =>
        !q ||
        `${d.product} ${d.brand} ${d.store} ${d.category}`.toLowerCase().includes(q),
    )
    .sort(SORTERS[state.sort]);
}

function filtersAreDefault() {
  return (
    state.q.trim() === "" &&
    state.category === "All" &&
    state.store === "All stores" &&
    state.minDiscount === 0 &&
    !state.realOnly
  );
}

// "Best deals" strip: the five highest-scoring deals, shown on the clean home
// view only (any search or filter hides it so results are never confusing).
function renderBest() {
  const wrap = $("bestWrap");
  if (!wrap) return;
  if (!filtersAreDefault()) {
    wrap.hidden = true;
    return;
  }
  wrap.hidden = false;
  const top = [...enriched].sort(SORTERS.score).slice(0, 5);
  $("bestGrid").innerHTML = top
    .map(
      (d) => `
  <article class="best-card">
    <div class="best-top">
      <span class="verdict ${verdictClass(d.verdict)}">${d.verdict}</span>
      <span class="score"><b>${d.score}</b><span>deal score</span></span>
    </div>
    <h3>${d.product}</h3>
    <p class="store-line">At <strong>${d.store}</strong></p>
    <div class="price-row">
      <span class="price">${money(d.price)}</span>
      <span class="usual">${money(d.usual)}</span>
      <span class="off">${d.pct}% off</span>
    </div>
    <a class="deal-link" href="${d.url}" target="_blank" rel="noopener">View deal at ${d.store}</a>
  </article>`,
    )
    .join("");
}

// Side-by-side price table for every product we checked at 2+ stores,
// cheapest first, so the store to buy from is obvious at a glance.
function renderCompare() {
  const el = $("compareTable");
  if (!el) return;
  const groups = [...byCompareKey.entries()]
    .map(([key, members]) => ({
      key,
      name: members[0].product,
      members: [...members].sort((a, b) => a.price - b.price),
    }))
    .sort((a, b) => b.members.length - a.members.length || a.name.localeCompare(b.name));
  el.innerHTML = groups
    .map((g) => {
      const min = g.members[0].price;
      const cells = g.members
        .map((m) => {
          const tag =
            m.price === min
              ? ` <span class="lowest">lowest</span>`
              : ` <span class="delta">+${money(m.price - min)}</span>`;
          return `<span class="cmp-store"><a href="${m.url}" target="_blank" rel="noopener">${m.store}</a> <strong>${money(m.price)}</strong>${tag}</span>`;
        })
        .join("");
      return `<div class="cmp-row"><span class="cmp-name">${g.name}</span><span class="cmp-stores">${cells}</span></div>`;
    })
    .join("");
}

function render() {
  const list = visibleDeals();
  grid.innerHTML = list.map(cardHTML).join("");
  emptyEl.hidden = list.length > 0;
  resultCount.textContent =
    list.length === enriched.length
      ? `Showing all ${list.length} checked deals, best score first.`
      : `Showing ${list.length} of ${enriched.length} checked deals.`;
  renderBest();
}

function buildControls() {
  const categories = ["All", ...new Set(enriched.map((d) => d.category))];
  $("chips").innerHTML = categories
    .map(
      (c) =>
        `<button type="button" class="chip" data-cat="${c}" aria-pressed="${c === state.category}">${c === "All" ? "All categories" : c}</button>`,
    )
    .join("");
  for (const chip of $("chips").querySelectorAll(".chip")) {
    chip.addEventListener("click", () => {
      state.category = chip.dataset.cat;
      for (const c of $("chips").querySelectorAll(".chip"))
        c.setAttribute("aria-pressed", String(c.dataset.cat === state.category));
      render();
    });
  }

  const stores = ["All stores", ...new Set(enriched.map((d) => d.store))];
  $("store").innerHTML = stores.map((s) => `<option>${s}</option>`).join("");

  // Reflect any shared-link state in the controls themselves.
  $("q").value = state.q;
  $("store").value = state.store;
  $("discount").value = String(state.minDiscount);
  $("sort").value = state.sort;
  $("realOnly").checked = state.realOnly;

  const storeCount = new Set(enriched.map((d) => d.store)).size;
  const newLows = enriched.filter((d) => d.verdict === "New low").length;
  const totalSaving = enriched.reduce((sum, d) => sum + d.saving, 0);
  const compared = [...byCompareKey.values()].filter((g) => g.length > 1).length;
  $("stats").textContent =
    `${enriched.length} deals · ${storeCount} stores · ${newLows} at their lowest price ever · ` +
    `${money(totalSaving)} in total savings vs usual prices · ${compared} products price-checked across stores · ` +
    `all checked ${CHECKED_LABEL}`;

  $("q").addEventListener("input", (e) => { state.q = e.target.value; render(); });
  $("store").addEventListener("change", (e) => { state.store = e.target.value; render(); });
  $("discount").addEventListener("change", (e) => { state.minDiscount = Number(e.target.value); render(); });
  $("sort").addEventListener("change", (e) => { state.sort = e.target.value; render(); });
  $("realOnly").addEventListener("change", (e) => { state.realOnly = e.target.checked; render(); });
  $("reset").addEventListener("click", () => {
    Object.assign(state, { q: "", category: "All", store: "All stores", minDiscount: 0, realOnly: false });
    $("q").value = ""; $("store").value = "All stores"; $("discount").value = "0"; $("realOnly").checked = false;
    for (const c of $("chips").querySelectorAll(".chip"))
      c.setAttribute("aria-pressed", String(c.dataset.cat === "All"));
    render();
  });
}

buildControls();
renderCompare();
render();
