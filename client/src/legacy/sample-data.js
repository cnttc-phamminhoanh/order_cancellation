/* ------------------------------------------------------------------
   SAMPLE DATA OVERLAY  (demo only)
   ------------------------------------------------------------------
   The source export (assets/data.js) carries no cost values and no
   purchasing / production progress fields. This file fills them with
   *deterministic* sample values so the dashboard and the SO detail
   drawer can be reviewed with realistic numbers.

   - assets/data.js is never edited: values are written at load time.
   - Aggregates are derived from these rows in assets/core.jsx, so the
     cards, the table footer and the drawer always agree.
   - To go back to the real source, delete this file's <script> tag
     in index.html (nothing else depends on it).
   - Cost is event-driven: material cost appears from the PO step on,
     LB cost from the material-issued step on; before that they stay
     a genuine 0.00 (null still renders as an em dash if a real export
     ever leaves a value empty).
------------------------------------------------------------------ */

(function () {
  var DASH = window.DASH_DATA;
  if (!DASH || !DASH.detail) return;

  /* ---------- seeded rng, so the demo is stable across reloads ---------- */
  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function addDays(iso, days) {
    var t = new Date(iso + "T00:00:00Z");
    if (isNaN(t.getTime())) return null;
    t.setUTCDate(t.getUTCDate() + days);
    return t.toISOString().slice(0, 10);
  }

  function between(rng, min, max) {
    return min + rng() * (max - min);
  }

  function intBetween(rng, min, max) {
    return Math.floor(between(rng, min, max + 1));
  }

  /* ---------- per-row generation ---------- */
  DASH.detail.forEach(function (row, index) {
    var seed = hash((row.so_no || "") + "|" + (row.po_no || "") + "|" + index);
    var rng = mulberry32(seed);

    /* progress dates are anchored before the SO date, in document order */
    var base = row.so_date ? String(row.so_date).slice(0, 10) : null;
    if (!base) {
      row.mrp_date = null;
      row.planned_date = null;
      row.po_date = null;
      row.temp_receipt_date = null;
      row.warehouse_receipt_date = null;
      row.mo_date = null;
      row.issued_date = null;
      row.po_count = null;
      row.mo_count = null;
      return;
    }

    var coverage = rng(); // how far the order got
    var mrp = addDays(base, -intBetween(rng, 62, 96));
    var planned = addDays(mrp, intBetween(rng, 2, 6));
    var po = addDays(planned, intBetween(rng, 3, 11));
    var temp = addDays(po, intBetween(rng, 9, 24));
    var warehouse = addDays(temp, intBetween(rng, 2, 9));

    var mo = addDays(mrp, intBetween(rng, 8, 22));
    var issued = addDays(mo, intBetween(rng, 14, 38));

    row.mrp_date = null;
    row.planned_date = null;
    row.po_date = null;
    row.temp_receipt_date = null;
    row.warehouse_receipt_date = null;
    row.mo_date = null;
    row.issued_date = null;
    row.po_count = null;
    row.mo_count = null;

    if (coverage < 0.1) return; // nothing recorded yet

    row.mrp_date = mrp;
    if (coverage < 0.3) return;

    row.planned_date = planned;
    if (coverage < 0.58) return;

    row.po_date = po;
    row.po_count = intBetween(rng, 1, 9);
    if (coverage < 0.78) return;

    row.temp_receipt_date = temp;
    if (coverage < 0.92) return;

    row.warehouse_receipt_date = warehouse;
  });

  /* production runs on its own seed stream so the two cards differ */
  DASH.detail.forEach(function (row, index) {
    var rng = mulberry32(hash("prod|" + (row.so_no || "") + "|" + (row.po_no || "") + "|" + index));
    // production only starts once purchasing has raised the PO
    if (!row.po_date) return;

    var mo = addDays(row.mrp_date, intBetween(rng, 8, 24));
    var issued = addDays(mo, intBetween(rng, 14, 40));
    var stage = rng();

    if (stage < 0.22) return; // no MO raised yet

    row.mo_date = mo;
    row.mo_count = intBetween(rng, 1, 4);

    if (stage < 0.7) return;
    row.issued_date = issued;
  });

  /* ---------- costs follow the progress events ----------
     Material Cost is incurred once purchasing reaches the PO step.
     LB Cost is incurred once production reaches Material issued.
     Below either event the cost stays a genuine 0.00 (nothing yet). */
  DASH.detail.forEach(function (row, index) {
    var rng = mulberry32(hash("cost|" + (row.so_no || "") + "|" + (row.po_no || "") + "|" + index));
    var qty = Math.abs(row.sheet_qty == null ? 0 : row.sheet_qty);

    var material = 0;
    if (row.po_date) {
      var materialPerSet = between(rng, 0.85, 3.6);
      material = round2(qty * materialPerSet);
    }

    var lb = 0;
    if (row.issued_date) {
      lb = round2(material * between(rng, 0.08, 0.34));
    }

    row.material_cost = material;
    row.lb_cost = lb;
  });

  /* ---------- drawer-only attributes ----------
     The export has no style / goods / CRD / close-date / reason-note
     fields, so they are derived deterministically here. Everything else
     (SO date, PO no., close type, buyer) stays exactly as exported. */
  /* Mixed-language, mixed-case catalogue: some SOs carry an English
     description (sentence case — never all caps), others a Chinese one,
     exactly like the real DB column. A few English entries start with a
     lowercase letter on purpose so the first-letter rule is visible. */
  var REASON_NOTES = {
    "手动结案-其他_Manual closing-Other": [
      "Closed double CO due to change PO#",
      "Duplicate SO created by mistake - closed",
      "closed per buyer request, replaced by new SO",
      "重复开单，客户更改PO号后关闭原单",
      "订单信息录入错误，作废后重新开单",
    ],
    "取消订单-其他_Order Cancellation-Other": [
      "Order released in error - cancel before cutting",
      "cancel per customer request, no further action",
      "客户临时调整销售计划，取消订单",
    ],
    "取消订单-客户提出_Order Cancellation - Customer suggested": [
      "Customer cancelled due to store closure",
      "Customer changed assortment - style dropped",
      "buyer cancelled by email, seasonal buy cut",
      "客户取消订单，门店关闭不再补货",
      "客户调整品类结构，该款不再下单",
    ],
    "手动结案 - 接受短数交货_Manual Closing - Acceptance of Shortage Delivery": [
      "Buyer accepts short shipment - balance not required",
      "short shipment accepted by customer, remainder closed",
      "客户接受短数交货，剩余数量不再补交",
    ],
    "手动结案-走货短数_Manual closing-Reduce the quantity of manufacturing": [
      "Reduce manufacturing qty due to material shortage",
      "Fabric shortage - production qty reduced to available material",
      "面料短码，生产数量按实际可用面料下调",
    ],
    "取消订单-产能问题_Order Cancellation-Related to Quantity": [
      "Capacity overbooked - order cancelled by factory",
      "insufficient line capacity, order dropped",
      "工厂产能不足，无法按交期完成，订单取消",
    ],
    "取消订单-物料问题_Order Cancellation-Related to Materials": [
      "Material unavailable - order cancelled",
      "Mill rejected booking, material cannot be sourced",
      "物料无法采购，供应商拒绝接单，订单取消",
      "面料缺货且无替代料，客户同意取消",
    ],
    "手动结案-物料质量_Manual closing-Material Quality": [
      "Material failed inspection - order closed",
      "Fabric shade band issue, order closed",
      "面料品质检验不合格，订单结案",
    ],
    "手动结案-尾箱问题_Manual closing-Related to Odd carton": [
      "Odd carton not accepted - balance closed",
      "Qty adjusted to full carton, remainder closed",
      "客户不接受尾箱，剩余数量结案处理",
    ],
    "手动结案-物料延迟_Manual closing-Materials are delayed": [
      "Material delayed beyond CRD - order closed",
      "Fabric arrived late, buyer closed the order",
      "面料到料延迟超过客户交期，订单结案",
      "物料延期，客户已另行采购，本单关闭",
    ],
  };

  function digits(seed, length) {
    var out = "";
    var v = seed >>> 0;
    while (out.length < length) {
      v = (Math.imul(v, 1103515245) + 12345) >>> 0;
      out += String(v % 10);
    }
    return out;
  }

  DASH.detail.forEach(function (row, index) {
    var seed = hash("attrs|" + (row.so_no || "") + "|" + (row.po_no || "") + "|" + index);
    var rng = mulberry32(seed);
    var base = row.so_date ? String(row.so_date).slice(0, 10) : null;

    var code = String(row.buyer || "")
      .replace(/[^A-Za-z]/g, "")
      .slice(0, 3)
      .toUpperCase();
    row.cust_style = (code || "GEN") + "-" + digits(seed, 5);
    row.goods_no = "SG" + digits(seed >>> 3, 6);

    /* SO Date (order created) always precedes the SO closed date (so_date) */
    row.so_created_date = base ? addDays(base, -intBetween(rng, 12, 96)) : null;

    var proCrd = base ? addDays(base, intBetween(rng, 42, 78)) : null;
    row.pro_crd = proCrd;
    row.cust_crd = proCrd ? addDays(proCrd, intBetween(rng, 2, 21)) : null;

    var notes = REASON_NOTES[row.close_type] || [];
    row.reason_note = notes.length ? notes[Math.floor(rng() * notes.length)] : null;
  });

  /* ---------- extra sample row: order-qty amendment ----------
     One hand-written row for the additional close type
     「订单数量变更 / Order Qty Amendment」, copied from the export line:
     the original order carries 3,654 sets and the amendment reduces 54 of
     them (`reduce_qty`), with no money attached and nothing shipped yet. */
  var AMEND_ROWS = [
    {
      so_no: "SODGI261203001",
      so_id: "1",
      po_no: "0778588",
      qty: 3654,
      reduce: 54,
      note: "Order quantity reduction",
    },
  ];

  AMEND_ROWS.forEach(function (a, i) {
    DASH.detail.push({
      so_no: a.so_no,
      so_id: a.so_id,
      po_no: a.po_no,
      buyer: "HADDAD",
      close_type: "订单数量变更_Order Qty Amendment",
      close_user_name: "ADMIN",
      /* the export carries the same day for order date and close date */
      so_date: "2026-12-03",
      so_created_date: "2026-12-03",
      sheet_qty: a.qty,
      reduce_qty: a.reduce,
      out_qty: 0,
      material_cost: 0,
      lb_cost: null,
      reason_note: a.note,
      cust_style: "HAD-" + digits(hash(a.so_no), 5),
      goods_no: "SG" + digits(hash("g|" + a.po_no), 6),
      pro_crd: addDays("2026-12-03", 42 + i * 3),
      cust_crd: addDays("2026-12-03", 56 + i * 4),
    });
  });

  /* the new close type needs its own card; counts are re-derived from
     DASH.detail in core.jsx, so only the shape matters here */
  DASH.close_type_cards.push({
    close_type: "订单数量变更_Order Qty Amendment",
    total_count: AMEND_ROWS.length,
    total_qty: 3654,
    yearly: [{ year: 2026, count: AMEND_ROWS.length, qty: 3654, material_cost: 0, lb_cost: 0 }],
    top_buyers: [{ name: "HADDAD", count: AMEND_ROWS.length, qty: 3654, pct: 100, material_cost: 0, lb_cost: 0 }],
    total_material_cost: 0,
    total_lb_cost: 0,
  });

  window.SAMPLE_DATA_ACTIVE = true;
  if (window.console && console.info) {
    console.info("[demo] sample cost / progress / style / CRD / close-date data applied (assets/sample-data.js)");
  }
})();
