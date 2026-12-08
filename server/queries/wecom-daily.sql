SET NOCOUNT ON;
DROP TABLE IF EXISTS #so, #so_key, #mo_raw, #target, #mo, #ratio, #wo, #mo_close, #lb, #lb_so;
DECLARE @usd_rate DECIMAL(18,8), @lb_factor DECIMAL(5,2) = 1.6, @lb_min_date DATE, @lb_max_date DATE;

-- 1. LẤY TỶ GIÁ USD
SELECT @usd_rate = MAX(cur_rate) FROM [RDS].erp_t8_GI.dbo.bas_cur WHERE cur_code = 'USD';

-- 2. LẤY DANH SÁCH SO ĐÓNG / HỦY / GIẢM SỐ LƯỢNG TRONG NGÀY
SELECT s.so_no, s.so_id, s.po_no, s.buyer, s.sheet_type, s.close_date, s.event_date, s.order_qty, s.reduce_qty,
    s.close_type, s.close_type AS close_type_desc, s.close_desc, s.closed_by,
    CAST(CASE WHEN s.cur_no = 'USD' THEN s.sheet_amt
    WHEN s.cur_no IN ('VND', 'RMB', 'HKD') THEN s.sheet_amt * s.cur_rate / NULLIF(@usd_rate, 0)
    ELSE NULL END AS DECIMAL(18,2)) AS material_cost INTO #so
FROM OPENQUERY([RDS], 'SELECT so.sheet_no AS so_no, so.sheet_id AS so_id, so1.cust_ord_no AS po_no,
    c.cust_name1 AS buyer, so1.sheet_type, so.close_date, so.close_date AS event_date,
    CASE WHEN so1.sheet_type = ''SODGI'' THEN org.sheet_qty ELSE so.sheet_qty END AS order_qty,
    CASE WHEN so1.sheet_type = ''SODGI'' THEN ABS(so.sheet_qty) ELSE 0 END AS reduce_qty,
    CASE WHEN so1.sheet_type = ''SODGI'' THEN st.sheet_desc ELSE t.base_name END AS close_type,
    CASE WHEN so1.sheet_type = ''SODGI'' THEN ''Order quantity reduction'' ELSE so.close_desc END AS close_desc,
    CASE WHEN so1.sheet_type = ''SODGI'' THEN creator.emp_name ELSE e.emp_name END AS closed_by,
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
    OR so1.sheet_type = ''SODGI''') s
WHERE s.event_date >= @report_date AND s.event_date < DATEADD(DAY, 1, @report_date);
CREATE INDEX IX_so ON #so(so_no, so_id);

-- 3. KHÓA SO DUY NHẤT
SELECT so_no, so_id, MAX(close_date) AS close_date INTO #so_key FROM #so GROUP BY so_no, so_id;
CREATE UNIQUE CLUSTERED INDEX IX_so_key ON #so_key(so_no, so_id);

-- 4. XÁC ĐỊNH MO LIÊN KẾT VỚI SO
-- LẤY TOÀN BỘ SO THUỘC CÁC MO LIÊN QUAN ĐỂ PHÂN BỔ CHI PHÍ CHÍNH XÁC
SELECT m.mo_no, m.so_no, m.so_id, m.qty INTO #mo_raw FROM OPENQUERY([RDS], 'SELECT m.sheet_no AS mo_no,
    m.ord_no AS so_no, m.ord_id AS so_id, SUM(CASE WHEN m.sheet_qty > 0 THEN m.sheet_qty ELSE NULL END) AS qty
    FROM erp_t8_GI.dbo.sfc_mo2 m WITH(NOLOCK) WHERE m.sheet_sta = ''1''
    GROUP BY m.sheet_no, m.ord_no, m.ord_id') m;
CREATE CLUSTERED INDEX IX_mo_raw ON #mo_raw(mo_no, so_no, so_id);

-- XÁC ĐỊNH MO THUỘC DANH SÁCH SO TRONG NGÀY
SELECT DISTINCT m.mo_no INTO #target FROM #mo_raw m
INNER JOIN #so_key s ON s.so_no = m.so_no AND s.so_id = m.so_id;
CREATE UNIQUE CLUSTERED INDEX IX_target ON #target(mo_no);

-- 5. TÍNH SỐ LƯỢNG MO THEO SO
SELECT m.mo_no, m.so_no, m.so_id, m.qty INTO #mo FROM #mo_raw m
INNER JOIN #target t ON t.mo_no = m.mo_no WHERE m.qty > 0;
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
SELECT a.mo_no, CAST(MAX(s.close_date) AS DATE) AS max_close_date INTO #mo_close FROM #ratio a
INNER JOIN #so_key s ON s.so_no = a.so_no AND s.so_id = a.so_id
WHERE s.close_date IS NOT NULL GROUP BY a.mo_no;
CREATE UNIQUE CLUSTERED INDEX IX_mo_close ON #mo_close(mo_no);

-- 8.2. LẤY CHI PHÍ NHÂN CÔNG
SELECT w.mo_no, c.RegDate AS work_date, SUM(CAST(c.cost AS DECIMAL(28,8))) AS lb_vnd,
    SUM(CASE WHEN c.cost IS NULL THEN 1 ELSE 0 END) AS missing_cost INTO #lb FROM #wo w
INNER JOIN #mo_close mc ON mc.mo_no = w.mo_no
INNER JOIN t_wo_igarment_cost_v3 c ON c.WrkOrder = w.wo
WHERE c.qty > 0 AND c.RegDate <= mc.max_close_date
GROUP BY w.mo_no, c.RegDate;
CREATE UNIQUE CLUSTERED INDEX IX_lb ON #lb(mo_no, work_date);
DROP TABLE IF EXISTS #mo_close;

-- 9. TỔNG HỢP LB COST THEO SO ID
SELECT s.so_no, s.so_id, SUM(l.lb_vnd * a.ratio) AS lb_vnd, SUM(l.missing_cost) AS missing_cost INTO #lb_so FROM #so_key s
INNER JOIN #ratio a ON a.so_no = s.so_no AND a.so_id = s.so_id
INNER JOIN #lb l ON l.mo_no = a.mo_no AND l.work_date <= CAST(s.close_date AS DATE)
GROUP BY s.so_no, s.so_id;
CREATE UNIQUE CLUSTERED INDEX IX_lb_so ON #lb_so(so_no, so_id);

-- 10. KẾT QUẢ WECom DAILY
SELECT s.so_no, s.so_id, s.po_no, s.buyer, s.order_qty, s.reduce_qty, s.close_type, s.close_type_desc,
    s.close_desc, s.closed_by, s.event_date, s.material_cost,
    CASE WHEN s.sheet_type = 'SODGI' THEN NULL WHEN s.close_date IS NULL THEN NULL
    WHEN NOT EXISTS(SELECT 1 FROM #mo m WHERE m.so_no = s.so_no AND m.so_id = s.so_id) THEN 0
    WHEN @lb_min_date IS NULL OR @lb_max_date IS NULL OR CAST(s.close_date AS DATE) < @lb_min_date
    OR CAST(s.close_date AS DATE) > @lb_max_date THEN NULL WHEN ISNULL(l.missing_cost, 0) > 0 THEN NULL
    ELSE CAST(ISNULL(l.lb_vnd, 0) * @lb_factor / NULLIF(@usd_rate, 0) AS DECIMAL(18,2)) END AS lb_cost
FROM #so s LEFT JOIN #lb_so l ON l.so_no = s.so_no AND l.so_id = s.so_id
ORDER BY s.event_date DESC, s.so_no, s.so_id;

-- 11. DỌN DẸP BẢNG TẠM
DROP TABLE IF EXISTS #lb_so, #lb, #wo, #ratio, #mo, #target, #so_key, #so;