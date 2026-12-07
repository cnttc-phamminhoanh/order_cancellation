const PAGE_SIZE = 20;

function buildPages(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push("gap-a");
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push("gap-b");
  pages.push(total);
  return pages;
}

function DetailTable({ filters, setFilters, page, setPage, colorByType, onOpenSo }) {
  const [sort, setSort] = React.useState({ key: "so_date", dir: "desc" });

  const rows = React.useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    let out = DASH.detail.filter((r) => {
      if (filters.type && r.close_type !== filters.type) return false;
      if (filters.year && String(r.so_date || "").slice(0, 4) !== String(filters.year)) return false;
      if (filters.buyer && r.buyer !== filters.buyer) return false;
      if (!q) return true;
      return (
        (r.buyer || "").toLowerCase().includes(q) ||
        (r.so_no || "").toLowerCase().includes(q) ||
        (r.so_line || "").toLowerCase().includes(q) ||
        (r.po_no || "").toLowerCase().includes(q) ||
        (r.close_user_name || "").toLowerCase().includes(q) ||
        closeDescOf(r).toLowerCase().includes(q)
      );
    });
    const dir = sort.dir === "asc" ? 1 : -1;
    out = out.slice().sort((a, b) => {
      let av = a[sort.key];
      let bv = b[sort.key];
      if (typeof av === "string" || typeof bv === "string") {
        return String(av || "").localeCompare(String(bv || "")) * dir;
      }
      return ((av || 0) - (bv || 0)) * dir;
    });
    return out;
  }, [filters.q, filters.type, filters.year, filters.buyer, sort.key, sort.dir]);

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * PAGE_SIZE;
  const visible = rows.slice(start, start + PAGE_SIZE);

  React.useEffect(() => {
    if (page !== safePage) setPage(safePage);
  }, [safePage, page, setPage]);

  const toggleSort = (key) => {
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "desc" }));
    setPage(1);
  };

  const th = (key, label, numeric) => (
    <th
      className={"sortable" + (sort.key === key ? " sorted" : "") + (numeric ? " n" : "")}
      onClick={() => toggleSort(key)}
      aria-sort={sort.key === key ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
      scope="col"
    >
      {label}
      <span className="arrow" aria-hidden="true">{sort.key === key ? (sort.dir === "asc" ? "↑" : "↓") : "↕"}</span>
    </th>
  );

  const clear = () => { setFilters({ q: "", type: "", year: "", buyer: "" }); setPage(1); };

  const exportExcel = async () => {
    if (!rows.length) return;

    try {
      const ExcelJS = (await import("exceljs")).default;
      const workbook = new ExcelJS.Workbook();

      workbook.creator = "SO Cancellation Dashboard";
      workbook.created = new Date();

      const ws = workbook.addWorksheet("Orders", {
        views: [{ state: "frozen", ySplit: 1 }]
      });

      const columns = [
        ["SO Date", 15],
        ["SO Closed", 15],
        ["SO No.", 21],
        ["ID", 8],
        ["PO No.", 18],
        ["Buyer", 25],
        ["Close Type", 48],
        ["Close Desc", 58],
        ["Order Qty", 16],
        ["Reduce Qty", 16],
        ["Material Cost (USD)", 22],
        ["LB Cost (USD)", 20],
        ["Ship Qty", 16],
        ["Closed By", 25]
      ];

      ws.columns = columns.map(([header, width]) => ({
        header,
        width
      }));

      const missing = (value) =>
        value === null || value === undefined || value === ""
          ? "-"
          : value;

      const numeric = (value) =>
        value === null || value === undefined || value === ""
          ? "-"
          : Number(value);

      rows.forEach((r) => {
        ws.addRow([
          missing(r.so_created_date),
          missing(r.so_date),
          missing(r.so_no),
          r.so_id ?? (r.so_line
            ? r.so_line.split("/").pop()
            : "-"),
          missing(r.po_no),
          missing(buyerLabel(r.buyer)),
          missing(typeLabel(r.close_type)),
          missing(closeDescOf(r)),
          numeric(r.sheet_qty),
          numeric(r.reduce_qty),
          numeric(r.material_cost),
          numeric(r.lb_cost),
          numeric(r.out_qty),
          missing(r.close_user_name)
        ]);
      });

      const border = {
        top: { style: "thin", color: { argb: "FFD9E2EC" } },
        left: { style: "thin", color: { argb: "FFD9E2EC" } },
        bottom: { style: "thin", color: { argb: "FFD9E2EC" } },
        right: { style: "thin", color: { argb: "FFD9E2EC" } }
      };

      // Header
      const header = ws.getRow(1);
      header.height = 34;

      header.eachCell((cell) => {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FF173A55" }
        };

        cell.font = {
          name: "Aptos",
          size: 11,
          bold: true,
          color: { argb: "FFFFFFFF" }
        };

        cell.alignment = {
          vertical: "middle",
          horizontal: "center",
          wrapText: true
        };

        cell.border = border;
      });

      // Data rows
      for (let rowNo = 2; rowNo <= ws.rowCount; rowNo++) {
        const row = ws.getRow(rowNo);
        row.height = 26;

        row.eachCell({ includeEmpty: true }, (cell, colNo) => {
          cell.font = {
            name: "Aptos",
            size: 10,
            color: { argb: "FF243447" }
          };

          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: {
              argb: rowNo % 2 === 0
                ? "FFFFFFFF"
                : "FFF1F6FA"
            }
          };

          cell.border = border;

          cell.alignment = {
            vertical: "middle",
            horizontal: [4, 9, 10, 11, 12, 13].includes(colNo)
              ? "right"
              : "left"
          };

          // Format numeric cells
          if (typeof cell.value === "number") {
            if ([11, 12].includes(colNo)) {
              cell.numFmt = '#,##0.00;[Red](#,##0.00);0.00';
            } else if ([9, 10, 13].includes(colNo)) {
              cell.numFmt = '#,##0.##';
            }
          }
        });

        // SO No. and PO No. are identifiers, not numbers
        [3, 5].forEach((colNo) => {
          row.getCell(colNo).numFmt = "@";
        });
      }

      // Filter all columns
      ws.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: ws.rowCount, column: columns.length }
      };

      // Generate and download XLSX
      const buffer = await workbook.xlsx.writeBuffer();

      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      const stamp = new Date().toISOString().slice(0, 10);

      link.href = url;
      link.download = `order-cancellations-${stamp}.xlsx`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      console.error("Excel export failed:", error);
      alert("Không thể xuất Excel. Vui lòng kiểm tra Console.");
    }
  };

  const hasFilter = Boolean(filters.q || filters.type || filters.year || filters.buyer);
  const pages = buildPages(safePage, totalPages);

  return (
    <section className="panel">
      <div className="toolbar">
        <div className="toolbar-row toolbar-row-filters">
          <div className="search">
            <IconSearch />
            <input
              type="search"
              value={filters.q}
              placeholder="Search SO, PO, buyer, user…"
              aria-label="Search records"
              onChange={(e) => { setFilters({ ...filters, q: e.target.value }); setPage(1); }}
            />
          </div>

          <label className="select-wrap">
            <select
              value={filters.type}
              aria-label="Filter by close type"
              onChange={(e) => { setFilters({ ...filters, type: e.target.value }); setPage(1); }}
            >
              <option value="">All close types</option>
              {CARDS.map((c) => (
                <option value={c.close_type} key={c.close_type}>{c.zh + " · " + c.en}</option>
              ))}
            </select>
            <IconChevronDown />
          </label>

          <label className="select-wrap">
            <select
              value={filters.year}
              aria-label="Filter by year"
              onChange={(e) => { setFilters({ ...filters, year: e.target.value }); setPage(1); }}
            >
              <option value="">All years</option>
              {YEARS_ALL.map((y) => (
                <option value={y} key={y}>Year {y}</option>
              ))}
            </select>
            <IconChevronDown />
          </label>

          <button
            type="button"
            className="export-btn"
            onClick={exportExcel}
            disabled={rows.length === 0}
            title={"Export " + fmtInt(rows.length) + " filtered order(s) to an Excel workbook"}
          >
            <IconDownload />
            Export Excel
          </button>
        </div>

        {hasFilter ? (
          <div className="toolbar-row toolbar-row-chips">
            {filters.type ? (
              <span className="chip" style={{ "--chip": colorByType[filters.type] || "#7b8894" }}>
                <span className="chip-dot" aria-hidden="true"></span>
                <span className="chip-key">Type</span>
                <span className="chip-val">{typeLabel(filters.type)}</span>
                <button type="button" aria-label="Clear close type filter" onClick={() => { setFilters({ ...filters, type: "" }); setPage(1); }}>
                  <IconClose />
                </button>
              </span>
            ) : null}

            {filters.year ? (
              <span className="chip" style={{ "--chip": "#7a5fa3" }}>
                <span className="chip-key">Year</span>
                <span className="chip-val">{filters.year}</span>
                <button type="button" aria-label="Clear year filter" onClick={() => { setFilters({ ...filters, year: "" }); setPage(1); }}>
                  <IconClose />
                </button>
              </span>
            ) : null}

            {filters.buyer ? (
              <span className="chip" style={{ "--chip": "#4571ab" }}>
                <span className="chip-key">Buyer</span>
                <span className="chip-val">{buyerLabel(filters.buyer)}</span>
                <button type="button" aria-label="Clear buyer filter" onClick={() => { setFilters({ ...filters, buyer: "" }); setPage(1); }}>
                  <IconClose />
                </button>
              </span>
            ) : null}

            <button type="button" className="clear-all" onClick={clear}>
              Clear filters
            </button>
          </div>
        ) : null}
      </div>

      <div className="table-scroll">
        <table className="detail">
          <thead>
            <tr>
              {th("so_created_date", "SO Date")}
              {th("so_date", "SO Closed")}
              <th scope="col">SO NO./ID</th>
              <th scope="col">PO No.</th>
              <th scope="col">Buyer</th>
              <th scope="col">Close Type</th>
              <th scope="col" className="col-desc">Close Desc</th>
              {th("sheet_qty", "Order Qty", true)}
              {th("reduce_qty", "Reduce Qty", true)}
              {th("material_cost", "Material Cost", true)}
              {th("lb_cost", "LB Cost", true)}
              {th("out_qty", "Ship Qty", true)}
              <th scope="col">Closed By</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r, i) => {
              const openRow = () => onOpenSo(r);
              const desc = closeDescOf(r);
              return (
                <tr
                  key={(r.so_line || r.so_no || "") + "-" + (start + i)}
                  className="row-open"
                  tabIndex={0}
                  aria-label={"View order detail " + (r.so_line || r.so_no || "")}
                  onClick={openRow}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openRow();
                    }
                  }}
                >
                  <td className="so">
                    {r.so_created_date ? String(r.so_created_date).split("-").reverse().join("/") : "—"}
                  </td>
                  <td className="so">{r.so_date ? String(r.so_date).split("-").reverse().join("/") : "—"}</td>
                  <td className="so">
                    {r.so_no ? <span className="so-num">{r.so_line || r.so_no}</span> : "—"}
                  </td>
                  <td className="po" title={r.po_no || ""}>{r.po_no || "—"}</td>
                  <td>{r.buyer ? buyerLabel(r.buyer) : "—"}</td>
                  <td>
                    <span className="type-tag">
                      <span className="swatch" style={{ background: colorByType[r.close_type] || "#7b8894" }} aria-hidden="true"></span>
                      <span className="txt" title={r.close_type}>{typeLabel(r.close_type)}</span>
                    </span>
                  </td>
                  <td className="desc">{desc || "—"}</td>
                  <td className="num">{dashFmt2.format(r.sheet_qty || 0)}</td>
                  <td className="num">{r.reduce_qty == null ? "—" : dashFmt2.format(r.reduce_qty)}</td>
                  <td className="num money">{r.material_cost == null ? "—" : fmtMoney(r.material_cost)}</td>
                  <td className="num money">{r.lb_cost == null ? "—" : fmtMoney(r.lb_cost)}</td>
                  <td className="num">{dashFmt2.format(r.out_qty || 0)}</td>
                  <td>{r.close_user_name || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {visible.length === 0 ? (
          <div className="empty">
            No records match the current filters.
            <button type="button" className="more" style={{ marginLeft: 10, verticalAlign: "middle" }} onClick={clear}>
              Clear filters
            </button>
          </div>
        ) : null}
      </div>

      <div className="pager">
        <div className="pager-info">
          Showing <b>{rows.length ? start + 1 : 0}–{Math.min(start + PAGE_SIZE, rows.length)}</b> of <b>{fmtInt(rows.length)}</b> orders
          {hasFilter ? " (filtered from " + fmtInt(DASH.detail.length) + ")" : ""}
        </div>
        <div className="pages">
          <button type="button" onClick={() => setPage(safePage - 1)} disabled={safePage === 1} aria-label="Previous page">←</button>
          {pages.map((p) =>
            typeof p === "string" ? (
              <span className="gap" key={p}>…</span>
            ) : (
              <button type="button" key={p} aria-current={p === safePage ? "page" : undefined} onClick={() => setPage(p)}>
                {p}
              </button>
            )
          )}
          <button type="button" onClick={() => setPage(safePage + 1)} disabled={safePage === totalPages} aria-label="Next page">→</button>
        </div>
      </div>
    </section>
  );
}

Object.assign(window, { DetailTable });
