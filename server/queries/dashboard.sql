SET NOCOUNT ON;
DROP TABLE IF EXISTS #so, #so_key, #ship, #target, #mo, #ratio, #wo, #lb, #lb_so, #result;
DECLARE @usd_rate DECIMAL(18,8), @lb_factor DECIMAL(5,2) = 1.6, @lb_min_date DATE, @lb_max_date DATE;

-- 1. LẤY TỶ GIÁ USD
SELECT @usd_rate = MAX(cur_rate) FROM [RDS].erp_t8_GI.dbo.bas_cur WHERE cur_code = 'USD';

-- 2. LẤY DANH SÁCH SO ĐÓNG / HỦY / GIẢM SỐ LƯỢNG
SELECT s.so_date, s.close_date, s.so_no, s.so_id, s.po_no, s.buyer, s.close_type, s.close_desc, s.closed_by,
    s.sheet_type, s.order_qty, s.reduce_qty, CAST(CASE WHEN s.cur_no = 'USD' THEN s.sheet_amt
    WHEN s.cur_no IN ('VND', 'RMB', 'HKD') THEN s.sheet_amt * s.cur_rate / NULLIF(@usd_rate, 0)
    ELSE NULL END AS DECIMAL(18,2)) AS material_cost INTO #so
FROM OPENQUERY([RDS], 'SELECT so1.sheet_date AS so_date, so.close_date, so.sheet_no AS so_no, so.sheet_id AS so_id,
    so1.cust_ord_no AS po_no, c.cust_name1 AS buyer, so1.sheet_type,
    CASE WHEN so1.sheet_type = ''SODGI'' THEN st.sheet_desc ELSE t.base_name END AS close_type,
    CASE WHEN so1.sheet_type = ''SODGI'' THEN ''Order quantity reduction'' ELSE so.close_desc END AS close_desc,
    CASE WHEN so1.sheet_type = ''SODGI'' THEN creator.emp_name ELSE e.emp_name END AS closed_by,
    CASE WHEN so1.sheet_type = ''SODGI'' THEN org.sheet_qty ELSE so.sheet_qty END AS order_qty,
    CASE WHEN so1.sheet_type = ''SODGI'' THEN ABS(so.sheet_qty) ELSE 0 END AS reduce_qty,
    so1.cur_no, so1.sheet_amt, cr.cur_rate FROM erp_t8_GI.dbo.sal_order2 so WITH(NOLOCK)
    INNER JOIN erp_t8_GI.dbo.sal_order1 so1 WITH(NOLOCK) ON so.sheet_no = so1.sheet_no
    LEFT JOIN erp_t8_GI.dbo.sal_order2 org WITH(NOLOCK) ON so1.sheet_type = ''SODGI''
    AND org.sheet_no = so.def23 AND org.sheet_id = TRY_CONVERT(INT, so.def06)
    LEFT JOIN erp_t8_GI.dbo.bas_base_code t WITH(NOLOCK) ON t.code_type = ''329'' AND t.base_code = so.close_type
    LEFT JOIN erp_t8_GI.dbo.bas_cust c WITH(NOLOCK) ON c.cust_no = so1.cust_no1
    LEFT JOIN erp_t8_GI.dbo.bas_emp e WITH(NOLOCK) ON e.emp_no = so.close_user
    LEFT JOIN erp_t8_GI.dbo.bas_emp creator WITH(NOLOCK) ON creator.emp_no = so1.create_user
    LEFT JOIN erp_t8_GI.dbo.bas_cur cr WITH(NOLOCK) ON cr.cur_code = so1.cur_no
    LEFT JOIN (SELECT sheet_type, MAX(sheet_desc) AS sheet_desc FROM erp_t8_GI.dbo.sys_sheet_type WITH(NOLOCK)
    WHERE sheet_type = ''SODGI'' GROUP BY sheet_type) st ON st.sheet_type = so1.sheet_type
    WHERE (so.close_type IS NOT NULL AND so.close_type NOT LIKE ''%[^0-9]%''
    AND LEN(so.close_type) BETWEEN 1 AND 3 AND TRY_CAST(so.close_type AS INT) < 900)
    OR so1.sheet_type = ''SODGI''') s;
CREATE INDEX IX_so ON #so(so_no, so_id);

-- KHÓA SO DUY NHẤT
SELECT so_no, so_id, MAX(close_date) AS close_date INTO #so_key FROM #so GROUP BY so_no, so_id;
CREATE UNIQUE CLUSTERED INDEX IX_so_key ON #so_key(so_no, so_id);

-- 3. LẤY SHIP QTY TỪ sal_out2
SELECT o.so_no, o.so_id, o.ship_qty INTO #ship FROM OPENQUERY([RDS], 'SELECT o.ord_no AS so_no, o.ord_id AS so_id,
    SUM(o.sheet_qty) AS ship_qty FROM erp_t8_GI.dbo.sal_out2 o WITH(NOLOCK) INNER JOIN(
    SELECT DISTINCT s2.sheet_no, s2.sheet_id FROM erp_t8_GI.dbo.sal_order2 s2 WITH(NOLOCK)
    INNER JOIN erp_t8_GI.dbo.sal_order1 s1 WITH(NOLOCK) ON s1.sheet_no = s2.sheet_no
    WHERE (s2.close_type IS NOT NULL AND s2.close_type NOT LIKE ''%[^0-9]%''
    AND LEN(s2.close_type) BETWEEN 1 AND 3 AND TRY_CAST(s2.close_type AS INT) < 900)
    OR s1.sheet_type = ''SODGI'') s ON s.sheet_no = o.ord_no AND s.sheet_id = o.ord_id
    WHERE o.sheet_sta = ''1'' GROUP BY o.ord_no, o.ord_id') o
INNER JOIN #so_key s ON s.so_no = o.so_no AND s.so_id = o.so_id;
CREATE UNIQUE CLUSTERED INDEX IX_ship ON #ship(so_no, so_id);

-- 4. XÁC ĐỊNH MO LIÊN KẾT VỚI SO
-- LẤY TOÀN BỘ SO THUỘC CÁC MO LIÊN QUAN
DROP TABLE IF EXISTS #mo_raw;
SELECT mo_no, so_no, so_id, qty INTO #mo_raw FROM OPENQUERY([RDS], 'SELECT m.sheet_no AS mo_no, m.ord_no AS so_no,
    m.ord_id AS so_id, SUM(CASE WHEN m.sheet_qty > 0 THEN m.sheet_qty ELSE NULL END) AS qty
    FROM erp_t8_GI.dbo.sfc_mo2 m WITH(NOLOCK) INNER JOIN(SELECT DISTINCT x.sheet_no AS mo_no
    FROM erp_t8_GI.dbo.sfc_mo2 x WITH(NOLOCK) INNER JOIN(SELECT DISTINCT s2.sheet_no, s2.sheet_id
    FROM erp_t8_GI.dbo.sal_order2 s2 WITH(NOLOCK) INNER JOIN erp_t8_GI.dbo.sal_order1 s1 WITH(NOLOCK)
    ON s1.sheet_no = s2.sheet_no WHERE (s2.close_type IS NOT NULL AND s2.close_type NOT LIKE ''%[^0-9]%''
    AND LEN(s2.close_type) BETWEEN 1 AND 3 AND TRY_CAST(s2.close_type AS INT) < 900)
    OR s1.sheet_type = ''SODGI'') s ON s.sheet_no = x.ord_no AND s.sheet_id = x.ord_id
    WHERE x.sheet_sta = ''1'') t ON t.mo_no = m.sheet_no WHERE m.sheet_sta = ''1''
    GROUP BY m.sheet_no, m.ord_no, m.ord_id');
CREATE CLUSTERED INDEX IX_mo_raw ON #mo_raw(mo_no, so_no, so_id);

-- XÁC ĐỊNH MO ĐÚNG PHẠM VI SO BAN ĐẦU
SELECT DISTINCT m.mo_no INTO #target FROM #mo_raw m INNER JOIN #so_key s ON s.so_no = m.so_no AND s.so_id = m.so_id;
CREATE UNIQUE CLUSTERED INDEX IX_target ON #target(mo_no);

-- 5. TÍNH SỐ LƯỢNG MO THEO SO
SELECT m.mo_no, m.so_no, m.so_id, m.qty INTO #mo FROM #mo_raw m INNER JOIN #target t ON t.mo_no = m.mo_no WHERE m.qty > 0;
CREATE CLUSTERED INDEX IX_mo ON #mo(mo_no, so_no, so_id);
CREATE NONCLUSTERED INDEX IX_mo_so ON #mo(so_no, so_id);
DROP TABLE IF EXISTS #mo_raw;

-- 6. TÍNH TỶ LỆ PHÂN BỔ LB COST
SELECT mo_no, so_no, so_id, CAST(qty * 1.0 / NULLIF(SUM(qty) OVER(PARTITION BY mo_no), 0)
    AS DECIMAL(18,10)) AS ratio INTO #ratio FROM #mo;
CREATE UNIQUE CLUSTERED INDEX IX_ratio ON #ratio(so_no, so_id, mo_no);

-- 7. LẤY DANH SÁCH WO LIÊN KẾT VỚI MO
SELECT DISTINCT w.wrk_order AS wo, t.mo_no INTO #wo FROM ig_pywrkord w WITH(NOLOCK)
INNER JOIN #target t ON w.ext_field07 = t.mo_no;
CREATE UNIQUE CLUSTERED INDEX IX_wo ON #wo(wo, mo_no);

-- 8. LẤY CHI PHÍ NHÂN CÔNG THỰC TẾ
SELECT @lb_min_date = MIN(RegDate), @lb_max_date = MAX(RegDate) FROM t_wo_igarment_cost_v3;

-- 8.1. XÁC ĐỊNH NGÀY ĐÓNG/HỦY LỚN NHẤT CỦA MO
DROP TABLE IF EXISTS #mo_close;
SELECT a.mo_no, CAST(MAX(s.close_date) AS DATE) AS max_close_date INTO #mo_close FROM #ratio a
INNER JOIN #so_key s ON s.so_no = a.so_no AND s.so_id = a.so_id WHERE s.close_date IS NOT NULL GROUP BY a.mo_no;
CREATE UNIQUE CLUSTERED INDEX IX_mo_close ON #mo_close(mo_no);

-- 8.2. LẤY CHI PHÍ NHÂN CÔNG
SELECT w.mo_no, c.RegDate AS work_date, SUM(CAST(c.cost AS DECIMAL(28,8))) AS lb_vnd,
    SUM(CASE WHEN c.cost IS NULL THEN 1 ELSE 0 END) AS missing_cost INTO #lb FROM #wo w
INNER JOIN #mo_close mc ON mc.mo_no = w.mo_no INNER JOIN t_wo_igarment_cost_v3 c ON c.WrkOrder = w.wo
WHERE c.qty > 0 AND c.RegDate <= mc.max_close_date
GROUP BY w.mo_no, c.RegDate;
CREATE UNIQUE CLUSTERED INDEX IX_lb ON #lb(mo_no, work_date);
DROP TABLE IF EXISTS #mo_close;

-- 9. TỔNG HỢP LB COST THEO SO ID
SELECT s.so_no, s.so_id, SUM(l.lb_vnd * a.ratio) AS lb_vnd, SUM(l.missing_cost) AS missing_cost INTO #lb_so FROM #so_key s
INNER JOIN #ratio a ON a.so_no = s.so_no AND a.so_id = s.so_id
INNER JOIN #lb l ON l.mo_no = a.mo_no AND l.work_date <= CAST(s.close_date AS DATE) GROUP BY s.so_no, s.so_id;
CREATE UNIQUE CLUSTERED INDEX IX_lb_so ON #lb_so(so_no, so_id);

-- 10. TẠO BẢNG KẾT QUẢ CHUNG
SELECT s.so_date, s.close_date, s.so_no, s.so_id, s.po_no, s.buyer, s.close_type, s.close_desc, s.closed_by,
    CAST(s.order_qty AS BIGINT) AS order_qty, CAST(s.reduce_qty AS BIGINT) AS reduce_qty,
    CAST(ISNULL(sh.ship_qty, 0) AS BIGINT) AS ship_qty, CAST(s.material_cost AS DECIMAL(18,2)) AS material_cost,
    CASE WHEN s.sheet_type = 'SODGI' THEN NULL WHEN s.close_date IS NULL THEN NULL
    WHEN NOT EXISTS(SELECT 1 FROM #mo m WHERE m.so_no = s.so_no AND m.so_id = s.so_id) THEN 0
    WHEN @lb_min_date IS NULL OR @lb_max_date IS NULL OR CAST(s.close_date AS DATE) < @lb_min_date
    OR CAST(s.close_date AS DATE) > @lb_max_date THEN NULL WHEN ISNULL(l.missing_cost, 0) > 0 THEN NULL
    ELSE CAST(ISNULL(l.lb_vnd, 0) * @lb_factor / NULLIF(@usd_rate, 0) AS DECIMAL(18,2)) END AS lb_cost INTO #result
FROM #so s LEFT JOIN #ship sh ON sh.so_no = s.so_no AND sh.so_id = s.so_id
LEFT JOIN #lb_so l ON l.so_no = s.so_no AND l.so_id = s.so_id;
CREATE INDEX IX_result ON #result(close_type);

-- 11. BẢNG 1: DANH SÁCH SO CHI TIẾT
SELECT CONVERT(VARCHAR(10), r.so_date, 103) AS so_date, CONVERT(VARCHAR(10), r.close_date, 103) AS close_date,
    r.so_no, r.so_id, r.po_no, r.buyer, r.close_type, r.close_desc, r.closed_by,
    r.order_qty, r.reduce_qty, r.material_cost, r.lb_cost, r.ship_qty
FROM #result r ORDER BY r.so_date DESC, r.so_no, r.so_id;

-- 12. BẢNG 2: TỔNG HỢP THEO NHÓM NGUYÊN NHÂN
SELECT g.close_type, g.total_so, g.order_qty, g.reduce_qty, g.material_cost, g.lb_cost,
    ISNULL((SELECT YEAR(y.close_date) AS [year], COUNT(*) AS total_so FROM #result y
    WHERE (y.close_type = g.close_type OR (y.close_type IS NULL AND g.close_type IS NULL)) AND y.close_date IS NOT NULL
    GROUP BY YEAR(y.close_date) ORDER BY [year] DESC FOR JSON PATH), '[]') AS yearly,
    ISNULL((SELECT ISNULL(NULLIF(LTRIM(RTRIM(b.buyer)), ''), 'Unknown') AS buyer, COUNT(*) AS total_so
    FROM #result b WHERE (b.close_type = g.close_type OR (b.close_type IS NULL AND g.close_type IS NULL))
    GROUP BY ISNULL(NULLIF(LTRIM(RTRIM(b.buyer)), ''), 'Unknown')
    ORDER BY total_so DESC, buyer FOR JSON PATH), '[]') AS buyers
FROM (SELECT close_type, COUNT(*) AS total_so, SUM(order_qty) AS order_qty, SUM(reduce_qty) AS reduce_qty,
    CAST(SUM(material_cost) AS DECIMAL(18,2)) AS material_cost, CAST(SUM(lb_cost) AS DECIMAL(18,2)) AS lb_cost
    FROM #result GROUP BY close_type) g ORDER BY g.total_so DESC;

-- 13. DỌN DẸP BẢNG TẠM
DROP TABLE IF EXISTS #result, #lb_so, #lb, #wo, #ratio, #mo, #target, #ship, #so_key, #so;