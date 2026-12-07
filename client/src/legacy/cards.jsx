function TypeCard({ card, base, yearWindowAll, activeBuyer, onBuyerClick, activeType, onTypeClick, activeYear, onYearClick, delay }) {
  const [openLocal, setOpenLocal] = React.useState(null);
  const open = openLocal === null ? yearWindowAll : openLocal;

  const allYears = card.years;
  const visible = open ? allYears : allYears.slice(0, 5);
  const hidden = allYears.length - 5;
  const max = Math.max.apply(null, allYears.map((y) => y.count).concat([1]));
  const nAll = Math.max(1, allYears.length - 1);

  const buyers = card.buyers;
  const half = Math.ceil(buyers.length / 2);
  const cols = [buyers.slice(0, half), buyers.slice(half)];

  /* Buyer names drop their parenthetical suffix, but two buyers can collapse
     onto the same label ("Carters CA" vs "Carters CA (Worldwide)"). Inside a
     single card a duplicate label would read as a typo, so those blocks keep
     the original name; unique labels keep the shortened form. */
  const labelSeen = {};
  buyers.forEach((b) => {
    const label = buyerLabel(b.name);
    labelSeen[label] = (labelSeen[label] || 0) + 1;
  });
  const buyerText = (b) => {
    const label = buyerLabel(b.name);
    return labelSeen[label] > 1 ? b.name : label;
  };

  /* Reduced qty is a real signal only for qty-amendment close types; the cell
     appears when the data carries it, so every card keeps the same 3-up strip
     unless a type actually reduces quantities. */
  const metrics = [
    { k: "Order qty", node: <React.Fragment>{fmtQty(card.total_qty)} <i>set</i></React.Fragment> },
    ...(card.total_reduce_qty > 0
      ? [{ k: "Reduced qty", node: <React.Fragment>{fmtQty(card.total_reduce_qty)} <i>set</i></React.Fragment> }]
      : []),
    { k: "Material cost", money: true, node: fmtMoney(card.total_material_cost) },
    { k: "LB cost", money: true, node: fmtMoney(card.total_lb_cost) },
  ];

  const share = (card.total_count / DASH.overview.total_orders) * 100;
  const isFiltered = activeType === card.close_type;
  const isYearPicked = (year) =>
    activeType === card.close_type && String(activeYear) === String(year);

  return (
    <article
      className={"tcard anim" + (isFiltered ? " is-filtered" : "")}
      style={{ "--c": base, animationDelay: (delay || 0) + "s" }}
    >
      {hidden > 0 ? (
        <button
          type="button"
          className="card-more"
          aria-expanded={open}
          aria-label={open ? "Show less" : "Show " + hidden + " more year" + (hidden > 1 ? "s" : "")}
          title={open ? "Show less" : "Show " + hidden + " more year" + (hidden > 1 ? "s" : "")}
          onClick={() => setOpenLocal(!open)}
        >
          <IconChevronDown size={12} />
        </button>
      ) : null}

      <div className="tcard-head">
        <span className="card-zh" lang="zh-CN">{card.zh}</span>
        <span className="tcard-name" title={card.en}>{card.en}</span>
      </div>

      <div className="tcard-total">
        <button
          type="button"
          className="tcard-total-btn"
          aria-pressed={isFiltered}
          aria-label={(isFiltered ? "Clear filter for " : "Filter table by ") + card.en}
          title={(isFiltered ? "Clear filter · " : "Filter table by ") + card.en}
          onClick={() => onTypeClick(card.close_type)}
        >
          <span className="n">
            {fmtInt(card.total_count)}
            <span className="pct">{fmtPct(share)}</span>
          </span>
          <span className="cta">{isFiltered ? "Filtering table" : "Filter table"}</span>
        </button>
      </div>

      <div
        className={"tcard-meta" + (metrics.length > 3 ? " is-wide" : "")}
        style={{ gridTemplateColumns: "repeat(" + metrics.length + ", minmax(0, 1fr))" }}
      >
        {metrics.map((m) => (
          <div className="m" key={m.k}>
            <span className="k">{m.k}</span>
            <span className={"v" + (m.money ? " money" : "")}>{m.node}</span>
          </div>
        ))}
      </div>

      <div className="years">
        {visible.map((row) => {
          const i = allYears.indexOf(row);
          const strength = 0.34 + (i / nAll) * 0.62;
          return (
            <button
              type="button"
              key={row.year}
              className={
                "yrow" +
                (row.count === 0 ? " is-zero" : "") +
                (isYearPicked(row.year) ? " is-active" : "")
              }
              onClick={() => onYearClick(card.close_type, row.year)}
              aria-pressed={isYearPicked(row.year)}
              disabled={row.count === 0}
              title={
                row.count === 0
                  ? row.year + " · no cancelled order"
                  : isYearPicked(row.year)
                    ? "Clear filter · " + card.en + " in " + row.year
                    : "Show " + fmtInt(row.count) + " SOs · " + card.en + " in " + row.year
              }
            >
              <span className="y">{row.year}</span>
              <span className="track">
                <span
                  className="fill"
                  style={{
                    width: Math.max(row.count > 0 ? 2 : 0, (row.count / max) * 100) + "%",
                    background: tint(base, strength),
                    animationDelay: (i * 0.03) + "s",
                  }}
                ></span>
              </span>
              <span className="v">{row.count}</span>
            </button>
          );
        })}
      </div>

      <div className="buyers">
        {buyers.length === 0 ? <div className="bempty">No buyer data</div> : null}
        {cols.map((col, ci) => (
          <div className="bcol" key={ci}>
            {col.map((b, bi) => {
              const rank = ci * half + bi;
              const strength = rank === 0 ? 0.26 : 0.1 + (rank % 2) * 0.06;
              const isActive = activeBuyer === b.name && activeType === card.close_type;
              return (
                <button
                  type="button"
                  key={b.name + bi}
                  className="bcell"
                  onClick={() => onBuyerClick(card.close_type, b.name)}
                  aria-pressed={isActive}
                  title={
                    buyerText(b) +
                    " · " + card.en +
                    " · " + fmtInt(b.count) + " orders · " + fmtPct(b.pct) + " · " + fmtQty(b.qty) + " set"
                  }
                  style={{
                    background: isActive ? shade(base, 0.42) : tint(base, strength),
                    color: isActive ? "#ffffff" : shade(base, 0.34),
                    border: "1px solid " + (isActive ? shade(base, 0.42) : "transparent"),
                    boxShadow: isActive ? "0 1px 3px " + shade(base, 0.25) : "none",
                    cursor: "pointer",
                  }}
                >
                  <span className="nm" title={b.name}>{buyerText(b)}</span>
                  <span className="ct">{b.count}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </article>
  );
}

function CardGrid({ colorByType, yearWindowAll, activeBuyer, onBuyerClick, activeType, onTypeClick, activeYear, onYearClick }) {
  /* Cards read largest-first by SO count; the colour comes from the same sort
     order (see getColorByRank), so rank 1 is always the widest card and always
     takes the rank-1 colour. close_type is the React key — never the index. */
  const ordered = sortCardsByVolume(CARDS);
  return (
    <div className="cards">
      {ordered.map((card, pos) => (
        <TypeCard
          key={card.close_type}
          card={card}
          base={colorByType[card.close_type]}
          delay={Math.min(pos, 7) * 0.035}
          yearWindowAll={yearWindowAll}
          activeBuyer={activeBuyer}
          onBuyerClick={onBuyerClick}
          activeType={activeType}
          onTypeClick={onTypeClick}
          activeYear={activeYear}
          onYearClick={onYearClick}
        />
      ))}
    </div>
  );
}

Object.assign(window, { TypeCard, CardGrid });
