/* ---------- SO detail drawer ----------
   Data flow: API 1 (already cached by the dashboard) paints the record
   immediately; API 2 is fetched per SO (so_no + so_id) and only its 13
   supplementary fields are layered on top. LB Cost is read from the
   API-1 record — it is never recalculated here. */

const DASH_NULL = "\u2014";

function fmtSoDate(v) {
  return v ? String(v).split("-").reverse().join("/") : DASH_NULL;
}

function closeKind(closeType) {
  return /^(Order Cancellation|取消)/.test(closeType || "") ? "Cancel" : "Close";
}

/* purchasing steps — order fixed by the business document flow */
const PURCHASE_STEPS = [
  { key: "mrp_date", label: "MRP generated" },
  { key: "pur_plan_date", label: "Purchase planned" },
  { key: "po_date", label: "Purchase order" },
  { key: "temporary_date", label: "Temporary receipt" },
  { key: "warehouse_date", label: "Warehouse receipt" },
];

const PRODUCTION_STEPS = [
  { key: "mo_date", label: "MO created" },
  { key: "issue_date", label: "Material issued" },
];

function Skeleton({ wide }) {
  return <span className={"dw-skel" + (wide ? " is-wide" : "")} aria-hidden="true"></span>;
}

function ProgressCard({ title, steps, detail, loading, accent, count, unit }) {
  const unitText = count == null ? "" : count + " " + unit + (count === 1 ? "" : "s");
  return (
    <section className="dw-card dw-progress" style={{ "--c": accent }}>
      <div className="dw-card-head">
        <h3 className="dw-card-title">{title}</h3>
        {count == null ? null : <span className="dw-count">{unitText}</span>}
      </div>
      <ul className="dw-steps">
        {steps.map((s) => {
          const raw = detail ? detail[s.key] : null;
          const done = Boolean(raw);
          return (
            <li className={"dw-step" + (done ? " is-done" : "")} key={s.key}>
              {done ? <IconCircleCheck /> : <IconCircleDashed />}
              <span className="nm">{s.label}</span>
              <span className="dt">
                {loading ? <Skeleton /> : done ? fmtSoDate(raw) : DASH_NULL}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ---------- API 1 + API 2 orchestration for one SO ---------- */
function useSoDetail(record) {
  const base = React.useMemo(
    () => (record && window.SO_API ? window.SO_API.toDashboardRecord(record) : null),
    [record]
  );
  const [reloadKey, setReloadKey] = React.useState(0);
  const [state, setState] = React.useState({ status: "idle", detail: null, error: null });
  const tokenRef = React.useRef(0);

  React.useEffect(() => {
    if (!base || !window.SO_API) {
      setState({ status: "idle", detail: null, error: null });
      return undefined;
    }

    const token = tokenRef.current + 1;
    tokenRef.current = token;
    /* API-1 fields only, while API 2 is in flight */
    setState({ status: "loading", detail: base, error: null });

    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    let cancelled = false;

    window.SO_API.fetchSoDetail(base.so_no, base.so_id, ctrl ? { signal: ctrl.signal } : {})
      .then((supplement) => {
        if (cancelled || token !== tokenRef.current) return; // user moved on to another SO
        const merged = window.SO_API.resolveDetail(base, supplement);
        setState({ status: "ready", detail: merged, error: null });
      })
      .catch((err) => {
        if (cancelled || token !== tokenRef.current) return;
        if (err && (err.code === "ABORTED" || err.name === "AbortError")) return;
        /* API 2 failed or returned nothing: keep the API-1 record as-is */
        setState({ status: "error", detail: base, error: err || { code: "UNKNOWN" } });
      });

    return () => {
      cancelled = true;
      tokenRef.current += 1;
      if (ctrl) ctrl.abort();
    };
  }, [base, reloadKey]);

  return {
    base,
    detail: state.detail,
    status: state.status,
    error: state.error,
    retry: React.useCallback(() => setReloadKey((k) => k + 1), []),
  };
}

function SoDrawer({ record, base, onClose }) {
  const panelRef = React.useRef(null);
  const open = Boolean(record);
  const { base: apiRecord, detail, status, error, retry } = useSoDetail(record);

  React.useEffect(() => {
    if (!open) return undefined;

    const html = document.documentElement;
    const body = document.body;
    const prevOverflow = body.style.overflow;
    const prevPad = body.style.paddingRight;
    const gap = window.innerWidth - html.clientWidth;
    body.style.overflow = "hidden";
    if (gap > 0) body.style.paddingRight = gap + "px";

    const opener = document.activeElement;
    if (panelRef.current) panelRef.current.focus({ preventScroll: true });

    const onKey = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const nodes = panelRef.current.querySelectorAll(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      body.style.overflow = prevOverflow;
      body.style.paddingRight = prevPad;
      if (opener && typeof opener.focus === "function") opener.focus();
    };
  }, [open, onClose]);

  if (!record || !apiRecord) return null;

  const d = detail || apiRecord;
  const loading = status === "loading";
  const failed = status === "error";
  const ui = apiRecord._ui || {};

  /* API-2 backed field: skeleton while loading, "—" when absent/after failure */
  const sup = (key, opts) => {
    const o = opts || {};
    if (loading) return <Skeleton wide={o.wide} />;
    const v = d[key];
    if (o.date) return fmtSoDate(v);
    if (o.num) return v == null ? DASH_NULL : dashFmt2.format(v);
    if (v == null || v === "") return DASH_NULL;
    return String(v);
  };

  const color = base || "#5c6871";
  const type = CARD_BY_TYPE[record.close_type];
  const zh = type ? type.zh : splitType(record.close_type || "").zh;
  const kind =
    d.close_type_desc === "reduce" ? "Reduce" :
    d.close_type_desc === "cancel" ? "Cancel" :
    d.close_type_desc === "close" ? "Close" :
    closeKind(d.close_type);

  const qty = d.order_qty == null ? DASH_NULL : dashFmt2.format(d.order_qty);
  const reduce = d.reduce_qty == null ? DASH_NULL : dashFmt2.format(d.reduce_qty);
  const ship = d.ship_qty == null ? DASH_NULL : dashFmt2.format(d.ship_qty);
  const mat = d.material_cost == null ? DASH_NULL : fmtMoney(d.material_cost);
  const lb = d.lb_cost == null ? DASH_NULL : fmtMoney(d.lb_cost);

  const info = [
    { k: "SO Date", v: fmtSoDate(d.so_date), fromApi2: false },
    { k: "PO No.", v: d.po_no || DASH_NULL, mono: true, fromApi2: false },
    { k: "Cust Style", v: sup("cust_style", { wide: true }), mono: true, fromApi2: true },
    { k: "Good No.", v: sup("good_no"), mono: true, fromApi2: true },
    { k: "Pro CRD", v: sup("pro_crd", { date: true }), fromApi2: true },
    { k: "Cust CRD", v: sup("cust_crd", { date: true }), fromApi2: true },
    { k: "Closed by", v: d.closed_by || DASH_NULL, fromApi2: false },
    { k: "Reduce Qty", v: reduce, mono: true, fromApi2: false },
    { k: "Ship Qty", v: ship, mono: true, fromApi2: false },
  ];

  const errorText = (() => {
    if (!failed) return "";
    if (error && error.code === "NOT_FOUND") return "SO Detail API found no record for this SO.";
    if (error && error.code === "MISMATCH") return "SO Detail API returned a different SO.";
    return "Could not load supplementary SO details.";
  })();

  return (
    <div className="dw-root" role="presentation">
      <div className="dw-scrim" onClick={onClose}></div>
      <aside
        className="dw-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dw-sonum"
        aria-busy={loading ? "true" : "false"}
        ref={panelRef}
        tabIndex={-1}
        style={{ "--c": color }}
      >
        <header className="dw-head">
          <div className="dw-head-text">
            <h2 className="dw-sonum" id="dw-sonum">
              <span>{ui.so_line || d.so_no || DASH_NULL}</span>
              <span className={"dw-kind" + (kind === "Cancel" ? " is-cancel" : " is-close")}>{kind}</span>
            </h2>
            <p className="dw-sub">
              <span>{d.buyer ? buyerLabel(d.buyer) : DASH_NULL}</span>
              <span className="dw-sep" aria-hidden="true">·</span>
              <span className="dw-closed">{fmtSoDate(d.close_date)}</span>
            </p>
          </div>
          <button
            type="button"
            className="dw-close"
            onClick={onClose}
            aria-label="Close detail"
            title="Close (Esc)"
          >            <IconClose size={12} />
          </button>
        </header>

        <div className="dw-scroll">
          {failed ? (
            <div className="dw-notice" role="status">
              <span className="dw-notice-txt">{errorText} Showing dashboard data only.</span>
              <button type="button" className="dw-notice-btn" onClick={retry}>Retry</button>
            </div>
          ) : null}

          <div className="dw-metrics">
            <div className="dw-metric">
              <span className="k">Order Qty</span>
              <span className="v">{qty} <i>set</i></span>
            </div>
            <div className="dw-metric">
              <span className="k">Material Cost</span>
              <span className="v money">{mat}</span>
            </div>
            <div className="dw-metric">
              <span className="k">LB Cost</span>
              <span className="v money">{lb}</span>
            </div>
          </div>

          <section className="dw-card">
            <div className="dw-card-head">
              <h3 className="dw-card-title">Order Information</h3>
            </div>
            <dl className="dw-desc">
              {info.map((f) => (
                <div className="dw-field" key={f.k}>
                  <dt>{f.k}</dt>
                  <dd className={(f.mono ? "mono " : "") + (f.fromApi2 ? "is-sup" : "")}>{f.v}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="dw-card dw-reason" style={{ "--c": color }}>
            <div className="dw-card-head">
              <h3 className="dw-card-title">Cancellation / Closure Reason</h3>
            </div>
            <div className="dw-reason-body">
              <span className="dw-reason-dot" aria-hidden="true"></span>
              <div className="dw-reason-text">
                {zh ? <span className="zh">{zh}</span> : null}
                <span className="en">{typeLabel(d.close_type)}</span>
                {loading || failed ? null : d.close_desc ? <span className="note">{closeDescText(d.close_desc)}</span> : null}
                {loading ? <span className="note"><Skeleton wide /></span> : null}
              </div>
            </div>
          </section>

          <div className="dw-progress-grid">
            <ProgressCard
              title="Purchasing Progress"
              steps={PURCHASE_STEPS}
              detail={d}
              loading={loading}
              accent="#127c71"
              count={ui.po_count}
              unit="PO"
            />
            <ProgressCard
              title="Production Progress"
              steps={PRODUCTION_STEPS}
              detail={d}
              loading={loading}
              accent="#7a5fa3"
              count={ui.mo_count}
              unit="MO"
            />
          </div>
        </div>
      </aside>
    </div>
  );
}

Object.assign(window, { SoDrawer, closeKind });
