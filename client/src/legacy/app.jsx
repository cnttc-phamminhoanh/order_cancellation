function App() {
  const [t, setTweak] = useTweaks(window.TWEAK_DEFAULTS || {});
  const [filters, setFilters] = React.useState({ q: "", type: "", year: "", buyer: "" });
  const [page, setPage] = React.useState(1);
  const [selected, setSelected] = React.useState(null);

  /* Step 1 — load the dashboard payload once and keep it cached.
     Opening an SO later only asks for the supplementary API-2 fields. */
  React.useEffect(() => {
    if (window.SO_API) window.SO_API.fetchDashboard().catch(() => {});
  }, []);
  const tableRef = React.useRef(null);

  const closeDrawer = React.useCallback(() => setSelected(null), []);

  // Smooth-scroll the detail table into view (below the fold of the card grid).
  const scrollToTable = React.useCallback(() => {
    requestAnimationFrame(() => {
      const el = tableRef.current;
      if (!el) return;
      const offset = 18;
      const top = el.getBoundingClientRect().top + window.pageYOffset - offset;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: Math.max(0, top), behavior: reduce ? "auto" : "smooth" });
    });
  }, []);

  const paletteKey = t.palette === "soft" ? "soft" : t.palette === "cool" ? "cool" : "rank";
  const colors = PALETTES[paletteKey];
  const yearWindowAll = t.yearWindow === "all";

  /* Colour follows rank, not identity: sort by SO count, then hand each card
     the palette entry for its position. Any new close_type the backend adds
     gets a colour here — no per-type mapping to maintain. */
  const colorByType = React.useMemo(() => {
    const map = {};
    sortCardsByVolume(CARDS).forEach((c, rank) => {
      map[c.close_type] = getColorByRank(rank, colors);
    });
    return map;
  }, [paletteKey]);

  React.useEffect(() => {
    document.documentElement.dataset.density = t.density || "regular";
  }, [t.density]);

  const onBuyerClick = (type, name) => {
    const same = filters.buyer === name && filters.type === type;
    setFilters((f) => ({
      ...f,
      buyer: same ? "" : name,
      type: same ? "" : type,
    }));
    setPage(1);
    if (!same) scrollToTable();
  };

  const onYearClick = (type, year) => {
    const same = filters.type === type && String(filters.year) === String(year);
    setFilters((f) => ({
      ...f,
      type: same ? "" : type,
      year: same ? "" : String(year),
    }));
    setPage(1);
    if (!same) scrollToTable();
  };

  const onTypeClick = (type) => {
    const next = filters.type === type ? "" : type;
    setFilters((f) => ({ ...f, type: next }));
    setPage(1);
    if (next) scrollToTable();
  };

  return (
    <div className="page">
      <header className="head anim">
        <div className="head-title">
          <span className="head-icon" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 32 32" className="mascot">
              <g className="mascot-ear mascot-ear-l">
                <path d="M9.1 14.2 7.5 5.2 14.6 9.6Z" fill="#2f6d65" />
                <path d="M10.2 12.6 9.5 8.5 12.6 10.7Z" fill="#f7bfcc" />
              </g>
              <g className="mascot-ear mascot-ear-r">
                <path d="M22.9 14.2 24.5 5.2 17.4 9.6Z" fill="#2f6d65" />
                <path d="M21.8 12.6 22.5 8.5 19.4 10.7Z" fill="#f7bfcc" />
              </g>
              <ellipse cx="16" cy="18.6" rx="10.9" ry="9.6" fill="#fbfdfc" stroke="#2f6d65" strokeWidth="1.3" />
              <ellipse cx="9.2" cy="21.4" rx="2" ry="1.3" fill="#f3a0b4" opacity="0.75" />
              <ellipse cx="22.8" cy="21.4" rx="2" ry="1.3" fill="#f3a0b4" opacity="0.75" />
              <g className="mascot-eyes">
                <ellipse cx="12.1" cy="17.6" rx="1.65" ry="1.9" fill="#1e3b36" />
                <ellipse cx="19.9" cy="17.6" rx="1.65" ry="1.9" fill="#1e3b36" />
              </g>
              <path d="M15.1 20.2h1.8l-.9 1.1z" fill="#ec8fa6" />
              <path d="M16 21.4v0.9" stroke="#2f6d65" strokeWidth="0.9" strokeLinecap="round" />
              <path d="M13.7 22.3c.75.85 1.6.85 2.35 0M15.95 22.3c.75.85 1.6.85 2.35 0" fill="none" stroke="#2f6d65" strokeWidth="0.85" strokeLinecap="round" />
              <g stroke="#2f6d65" strokeWidth="0.75" strokeLinecap="round" opacity="0.55">
                <path d="M5.9 20.1 3.2 19.4" />
                <path d="M5.9 22.6 3.4 23.1" />
                <path d="M26.1 20.1 28.8 19.4" />
                <path d="M26.1 22.6 28.6 23.1" />
              </g>
            </svg>
          </span>
          <h1>Order Cancellation Dashboard</h1>
        </div>
      </header>

      <main className="cards-section">
        <CardGrid
          colorByType={colorByType}
          yearWindowAll={yearWindowAll}
          activeBuyer={filters.buyer}
          onBuyerClick={onBuyerClick}
          activeType={filters.type}
          onTypeClick={onTypeClick}
          activeYear={filters.year}
          onYearClick={onYearClick}
        />
      </main>

      <section className="section" ref={tableRef} id="detail-table">
        <DetailTable
          filters={filters}
          setFilters={setFilters}
          page={page}
          setPage={setPage}
          colorByType={colorByType}
          onOpenSo={setSelected}
        />
      </section>

      <SoDrawer
        record={selected}
        base={selected ? colorByType[selected.close_type] : null}
        onClose={closeDrawer}
      />

      <TweaksPanel title="Tweaks">
        <TweakSection label="Card colours" />
        <TweakRadio
          label="Palette"
          value={paletteKey}
          options={[{ value: "rank", label: "Rank" }, { value: "cool", label: "Cool" }, { value: "soft", label: "Soft" }]}
          onChange={(v) => setTweak("palette", v)}
        />
        <TweakSection label="Year chart" />
        <TweakRadio
          label="Default"
          value={t.yearWindow}
          options={[{ value: "5", label: "5 years" }, { value: "all", label: "All" }]}
          onChange={(v) => setTweak("yearWindow", v)}
        />
        <TweakSection label="Display" />
        <TweakRadio
          label="Density"
          value={t.density}
          options={[{ value: "regular", label: "Roomy" }, { value: "compact", label: "Compact" }]}
          onChange={(v) => setTweak("density", v)}
        />
      </TweaksPanel>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
