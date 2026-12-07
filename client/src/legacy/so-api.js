(function () {
  /* ---------- field contract (25 fields total) ---------- */
  var API1_FIELDS = [
    "so_no", "so_id", "buyer", "close_date", "order_qty", "reduce_qty",
    "material_cost", "lb_cost", "so_date", "po_no", "closed_by", "ship_qty",
    "close_type", "close_desc",
  ];
  var API2_FIELDS = [
    "close_type_desc", "cust_style", "good_no", "pro_crd", "cust_crd",
    "mrp_date", "pur_plan_date", "po_date", "temporary_date",
    "warehouse_date", "mo_date", "issue_date",
  ];
  var DETAIL_FIELDS = [
    "so_no", "so_id", "close_type_desc", "buyer", "close_date", "order_qty",
    "reduce_qty", "material_cost", "lb_cost", "so_date", "po_no", "cust_style",
    "good_no", "pro_crd", "cust_crd", "closed_by", "ship_qty", "close_type",
    "close_desc", "mrp_date", "pur_plan_date", "po_date", "temporary_date",
    "warehouse_date", "mo_date", "issue_date",
  ];

  /* ---------- helpers ---------- */
  function hash(str) {
    var h = 2166136261;
    var s = String(str == null ? "" : str);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function num(v) {
    if (v === null || v === undefined || v === "") return null;
    var n = Number(v);
    return isNaN(n) ? null : Math.abs(n);
  }

  /* quantities keep their sign: an order-qty amendment is stored negative
     (-54 = 54 units released), and the UI must show it as such */
  function signedNum(v) {
    if (v === null || v === undefined || v === "") return null;
    var n = Number(v);
    return isNaN(n) ? null : n;
  }

  function str(v) {
    return v === null || v === undefined || v === "" ? null : String(v);
  }

  function keyOf(so_no, so_id) {
    return String(so_no == null ? "" : so_no) + "||" + String(so_id == null ? "" : so_id);
  }

  function isPresent(v) {
    if (v === null || v === undefined) return false;
    if (typeof v === "string" && v.trim() === "") return false;
    return true;
  }

  function apiError(code, message) {
    var err = new Error(message || code);
    err.name = "SoApiError";
    err.code = code;
    return err;
  }

  /* The export carries no so_id. Derive a stable placeholder from the
     record's own identity so the pair so_no + so_id stays unique and
     repeatable; a real API 1 payload simply provides `so_id` instead. */
  function deriveSoId(raw, index) {
    if (raw.so_id !== null && raw.so_id !== undefined && raw.so_id !== "") return String(raw.so_id);
    return String(hash((raw.so_no || "") + "|" + (raw.po_no || "") + "|" + index)).slice(0, 9);
  }

  function typeDesc(closeType) {
    if (!closeType) return null;
    if (typeof window.splitType === "function") {
      var t = window.splitType(closeType);
      if (t && t.en) return t.en;
    }
    return String(closeType);
  }

  /* ---------- caches ---------- */
  var cache = {
    list: null,
    listPromise: null,
    byKey: Object.create(null), // so_no||so_id -> { raw, record }
    byRaw: new WeakMap(),       // source row -> cached record
  };

  function normalizeDate(value) {
    if (!value) return null;
    var s = String(value);
    var m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (m) return m[3] + "-" + m[2] + "-" + m[1];
    return s.slice(0, 10);
  }

  /* ---------- API 1: dashboard payload ---------- */
  function buildRecord(raw, index) {
    var rec = {};

    for (var i = 0; i < DETAIL_FIELDS.length; i++) {
      rec[DETAIL_FIELDS[i]] = null;
    }

    rec.so_no = str(raw.so_no);
    rec.so_id = deriveSoId(raw, index);
    rec.buyer = str(raw.buyer);

    // Phân biệt ngày đóng và ngày tạo SO
    rec.close_date = normalizeDate(raw.close_date);
    rec.so_date = normalizeDate(raw.so_created_date);

    rec.order_qty = signedNum(raw.order_qty);
    rec.reduce_qty = signedNum(raw.reduce_qty);

    // Giữ nguyên NULL của LB Cost
    rec.material_cost = signedNum(raw.material_cost);
    rec.lb_cost = signedNum(raw.lb_cost);

    rec.po_no = str(raw.po_no);
    rec.closed_by = str(raw.closed_by);
    rec.ship_qty = signedNum(raw.ship_qty);
    rec.close_type = str(raw.close_type);
    rec.close_desc = str(raw.close_desc);

    Object.defineProperty(rec, "_ui", {
      value: {
        so_line: raw.so_line || raw.so_no || null,
        po_count: raw.po_count == null ? null : raw.po_count,
        mo_count: raw.mo_count == null ? null : raw.mo_count
      },
      enumerable: false,
      writable: true
    });

    return rec;
  }


  function buildList() {
    var DASH = window.DASH_DATA;
    var rows = (DASH && DASH.detail) || [];
    var list = new Array(rows.length);
    for (var i = 0; i < rows.length; i++) {
      var raw = rows[i];
      var rec = buildRecord(raw, i);
      list[i] = rec;
      cache.byKey[keyOf(rec.so_no, rec.so_id)] = { raw: raw, record: rec };
      cache.byRaw.set(raw, rec);
    }
    cache.list = list;
    return list;
  }

  /* ---------- API 2: single SO detail ---------- */
  function supplementFrom(raw, so_no, so_id) {
    var sup = {};
    for (var i = 0; i < API2_FIELDS.length; i++) sup[API2_FIELDS[i]] = null;
    sup.close_type_desc = typeDesc(raw.close_type);
    sup.cust_style = str(raw.cust_style);
    sup.good_no = str(raw.goods_no);
    sup.pro_crd = str(raw.pro_crd);
    sup.cust_crd = str(raw.cust_crd);
    sup.mrp_date = str(raw.mrp_date);
    sup.pur_plan_date = str(raw.planned_date);
    sup.po_date = str(raw.po_date);
    sup.temporary_date = str(raw.temp_receipt_date);
    sup.warehouse_date = str(raw.warehouse_receipt_date);
    sup.mo_date = str(raw.mo_date);
    sup.issue_date = str(raw.issued_date);
    /* identity echoed back by API 2 (used to verify the match) */
    sup.so_no = so_no;
    sup.so_id = so_id;
    return sup;
  }

  /* ---------- merge (API 1 is the base, API 2 only fills gaps) ---------- */
  function mergeSo(base, supplement) {
    var out = {};
    for (var i = 0; i < DETAIL_FIELDS.length; i++) {
      var f = DETAIL_FIELDS[i];
      var b = base ? base[f] : undefined;
      var s = supplement ? supplement[f] : undefined;
      /* never overwrite API-1 data with null / undefined / "" */
      out[f] = isPresent(b) ? b : isPresent(s) ? s : null;
    }
    return out;
  }

  /* the static payload can be materialised synchronously, so a row can be
     opened before API 1 has even resolved — the key stays identical */
  function ensureCache() {
    if (!cache.list && window.DASH_DATA && window.DASH_DATA.detail) buildList();
    return cache.list;
  }

  /* ---------- transport seam ---------- */
  var adapter = {
    dashboardUrl: "/api/so/dashboard",
    detailUrl: "/api/so",    

    fetchDashboard: function () {
      return fetch(adapter.dashboardUrl, {
        headers: { Accept: "application/json" }
      })
        .then(function (res) {
          if (!res.ok) {
            throw apiError("HTTP_" + res.status, "API 1 failed");
          }
          return res.json();
        })
        .then(function (json) {
          if (
            !json.success ||
            !json.data ||
            !Array.isArray(json.data.orders)
          ) {
            throw apiError("INVALID_DATA", "Invalid API 1 response");
          }

          return {
            rows: json.data.orders,
            groups: json.data.groups || []
          };
        });
    },


    fetchSoDetail: function (so_no, so_id, opts) {
      var signal = opts && opts.signal; 
      if (adapter.detailUrl) {
        var url =
          adapter.detailUrl + "/" +
          encodeURIComponent(so_no) + "/" +
          encodeURIComponent(so_id);

        return fetch(url, {
          headers: { Accept: "application/json" },
          signal: signal
        })
          .then(function (res) {
            if (res.status === 404) {
              throw apiError("NOT_FOUND", "SO not found");
            }

            if (!res.ok) {
              throw apiError("HTTP_" + res.status, "API 2 failed");
            }

            return res.json();
          })
          .then(function (json) {
            if (!json || !json.success || !json.data) {
              throw apiError("INVALID_DATA", "Invalid API 2 response");
            }

            return json.data;
          });
      }


      /* static stand-in: same key lookup, plus a real async delay so the
         loading state and the rapid-switch guard can be exercised */
      return new Promise(function (resolve, reject) {
        var timer = null;
        function done() {
          if (signal && signal.aborted) return;
          var hit = cache.byKey[keyOf(so_no, so_id)];
          if (!hit) {
            reject(apiError("NOT_FOUND", "API 2: no SO for " + keyOf(so_no, so_id)));
            return;
          }
          resolve(supplementFrom(hit.raw, so_no, so_id));
        }
        var delay = 420 + (hash(keyOf(so_no, so_id)) % 380);
        timer = setTimeout(done, delay);
        if (signal) {
          if (signal.aborted) {
            clearTimeout(timer);
            reject(apiError("ABORTED", "API 2 aborted"));
            return;
          }
          signal.addEventListener("abort", function () {
            clearTimeout(timer);
            reject(apiError("ABORTED", "API 2 aborted"));
          });
        }
      });
    },
  };

  /* ---------- public surface ---------- */
  var SO_API = {
    API1_FIELDS: API1_FIELDS,
    API2_FIELDS: API2_FIELDS,
    DETAIL_FIELDS: DETAIL_FIELDS,
    adapter: adapter,
    error: apiError,
    keyOf: keyOf,
    mergeSo: mergeSo,

    /* step 1 — load once, then serve from cache */
    fetchDashboard: function () {
      if (!adapter.dashboardUrl) {
        ensureCache();
      }
      if (cache.list) {
        return Promise.resolve(cache.list);
      }
      if (!cache.listPromise) {
        cache.listPromise = adapter.fetchDashboard().then(function (payload) {
          cache.listPromise = null;
          if (payload && payload.list) return payload.list;
          if (payload && Array.isArray(payload.rows)) {
            /* a real API 1 returns raw rows; normalise them the same way */
            var rows = payload.rows;
            var list = new Array(rows.length);
            for (var i = 0; i < rows.length; i++) {
              var rec = buildRecord(rows[i], i);
              list[i] = rec;
              cache.byKey[keyOf(rec.so_no, rec.so_id)] = { raw: rows[i], record: rec };
              cache.byRaw.set(rows[i], rec);
            }
            cache.list = list;
            return list;
          }
          return buildList();
        });
      }
      return cache.listPromise;
    },

    /* the cached API-1 list, or null before it is loaded */
    getList: function () {
      return ensureCache();
    },

    /* map a table row to its cached API-1 record (no LB recompute) */
    toDashboardRecord: function (raw) {
      if (!raw) return null;
      ensureCache();
      var hit = cache.byRaw.get(raw);
      if (hit) return hit;
      /* unknown row (real API payload that arrived later): index it now so the
         so_no + so_id key stays stable for the API-2 lookup */
      var DASH = window.DASH_DATA;
      var idx = DASH && DASH.detail ? DASH.detail.indexOf(raw) : -1;
      var rec = buildRecord(raw, idx >= 0 ? idx : 0);
      cache.byKey[keyOf(rec.so_no, rec.so_id)] = { raw: raw, record: rec };
      cache.byRaw.set(raw, rec);
      return rec;
    },

    /* step 2 — API 2 lookup, called only when an SO is opened */
    fetchSoDetail: function (so_no, so_id, opts) {
      return adapter.fetchSoDetail(so_no, so_id, opts || {});
    },

    /* step 3 — base = API 1, supplement = API 2 */
    resolveDetail: function (base, supplement) {
      if (supplement && (isPresent(supplement.so_no) || isPresent(supplement.so_id))) {
        var noOk = String(supplement.so_no) === String(base.so_no);
        var idOk = String(supplement.so_id) === String(base.so_id);
        if (!noOk || !idOk) throw apiError("MISMATCH", "API 2 returned a different SO");
      }
      if (supplement) {
        var dateFields = [
          "pro_crd","cust_crd","mrp_date","pur_plan_date","po_date","temporary_date","warehouse_date","mo_date","issue_date"
        ];
        supplement = { ...supplement };
        dateFields.forEach(function (field) {supplement[field] = normalizeDate(supplement[field]);});
      }
      return mergeSo(base, supplement);
    },

    /* schema guard used by the completion checks */
    assertSchema: function (obj) {
      var missing = DETAIL_FIELDS.filter(function (f) {
        return !(f in obj);
      });
      return { ok: missing.length === 0, missing: missing, count: Object.keys(obj).length };
    },
  };

  window.SO_API = SO_API;
})();
