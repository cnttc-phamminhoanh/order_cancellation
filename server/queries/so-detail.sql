SET NOCOUNT ON;
DECLARE @remote_sql NVARCHAR(MAX);
DECLARE @sql NVARCHAR(MAX);
SET @remote_sql = N'SET NOCOUNT ON;
DECLARE @so_no VARCHAR(50) = ''' + REPLACE(@so_no, '''', '''''') + N''', @so_id INT = ' + CAST(@so_id AS VARCHAR(20)) + N';

-- 1. KIỂM TRA MRP
;WITH cte_mrp AS(SELECT DISTINCT r.sheet_no AS mrp_no, r.sheet_id AS mrp_id, r1.sheet_date AS mrp_date
FROM erp_t8_GI.dbo.mrp_mrp3 r3 WITH(NOLOCK) INNER JOIN erp_t8_GI.dbo.mrp_mrp2 r WITH(NOLOCK)
ON r.sheet_no = r3.sheet_no AND r.goods_no = r3.child_no
INNER JOIN erp_t8_GI.dbo.mrp_mrp1 r1 WITH(NOLOCK) ON r1.sheet_no = r3.sheet_no
WHERE r3.ord_no = @so_no AND r3.ord_id = @so_id AND r3.sheet_qty > 0),

-- 2. KIỂM TRA KẾ HOẠCH MUA NPL
cte_plan AS(SELECT DISTINCT p.sheet_no AS plan_no, p.sheet_id AS plan_id, p1.sheet_date AS pur_plan_date
FROM cte_mrp r INNER JOIN erp_t8_GI.dbo.pur_plan2 p WITH(NOLOCK) ON p.mrp_no = r.mrp_no AND p.mrp_id = r.mrp_id
LEFT JOIN erp_t8_GI.dbo.pur_plan1 p1 WITH(NOLOCK) ON p1.sheet_no = p.sheet_no),

-- 3. KIỂM TRA PO MUA NPL
cte_po AS(SELECT DISTINCT o.sheet_no AS pur_no, o.sheet_id AS pur_id, o1.sheet_date AS po_date
FROM cte_plan p INNER JOIN erp_t8_GI.dbo.pur_order2 o WITH(NOLOCK) ON o.plan_no = p.plan_no AND o.plan_id = p.plan_id
LEFT JOIN erp_t8_GI.dbo.pur_order1 o1 WITH(NOLOCK) ON o1.sheet_no = o.sheet_no AND o1.sheet_sta = ''1''),

-- 4. KIỂM TRA TẠM NHẬP
cte_notice AS(SELECT DISTINCT n.sheet_no AS notice_no, n.sheet_id AS notice_id, n1.sheet_date AS temporary_date
FROM cte_po p INNER JOIN erp_t8_GI.dbo.pur_notice2 n WITH(NOLOCK)
ON n.pur_no = p.pur_no AND n.pur_id = p.pur_id AND n.sheet_sta = ''1''
LEFT JOIN erp_t8_GI.dbo.pur_notice1 n1 WITH(NOLOCK)
ON n1.sheet_no = n.sheet_no AND n1.sheet_sta = ''1'' AND n1.sheet_type = ''PZGI''),

-- 5. KIỂM TRA NHẬP KHO CHÍNH THỨC
cte_receipt AS(SELECT MIN(i1.sheet_date) AS warehouse_date FROM cte_notice n
INNER JOIN erp_t8_GI.dbo.pur_in2 i WITH(NOLOCK) ON i.notice_no = n.notice_no AND i.notice_id = n.notice_id AND i.sheet_sta = ''1''
INNER JOIN erp_t8_GI.dbo.pur_in1 i1 WITH(NOLOCK) ON i1.sheet_no = i.sheet_no AND i1.sheet_sta = ''1''
WHERE i1.sheet_type IN (''PIGI'', ''PTGI'', ''PTGIA'')),

-- 6. KIỂM TRA MO SẢN XUẤT
cte_mo AS(SELECT DISTINCT m1.sheet_no AS mo_no, m1.sheet_date AS mo_date FROM erp_t8_GI.dbo.sfc_mo2 m2 WITH(NOLOCK)
INNER JOIN erp_t8_GI.dbo.sfc_mo1 m1 WITH(NOLOCK) ON m1.sheet_no = m2.sheet_no AND m1.sheet_sta = ''1''
WHERE m2.ord_no = @so_no AND m2.ord_id = @so_id AND m2.sheet_sta = ''1'' AND m1.sheet_type IN (''MOGI'', ''MOGIB'')),

-- 7. KIỂM TRA PHÁT LIỆU
cte_issue AS(SELECT MIN(o1.sheet_date) AS issue_date FROM cte_mo m
INNER JOIN erp_t8_GI.dbo.scm_out2 o2 WITH(NOLOCK) ON o2.mo_no = m.mo_no AND o2.sheet_sta = ''1''
INNER JOIN erp_t8_GI.dbo.scm_out1 o1 WITH(NOLOCK) ON o1.sheet_no = o2.sheet_no AND o1.sheet_sta = ''1''
WHERE LEFT(o2.goods_no, 1) NOT IN (''S'', ''J'', ''F'') AND o1.sheet_no LIKE ''W%''
AND CHARINDEX(''-CK'', o1.sheet_no) = 0 AND o2.add_flag > 0)

-- 8. KẾT QUẢ CHI TIẾT SO
SELECT s.sheet_no AS so_no, s.sheet_id AS so_id, CASE WHEN s1.sheet_type = ''SODGI'' THEN ''reduce''
WHEN LEFT(s.close_type, 1) = ''1'' THEN ''cancel'' ELSE ''close'' END AS close_type_desc,
g.bar_no AS cust_style, s.goods_no AS good_no, CAST(s.del_date AS DATE) AS pro_crd,
CAST(s.def25 AS DATE) AS cust_crd, CAST((SELECT MIN(mrp_date) FROM cte_mrp) AS DATE) AS mrp_date,
CAST((SELECT MIN(pur_plan_date) FROM cte_plan) AS DATE) AS pur_plan_date,
CAST((SELECT MIN(po_date) FROM cte_po) AS DATE) AS po_date,
CAST((SELECT MIN(temporary_date) FROM cte_notice) AS DATE) AS temporary_date,
CAST((SELECT warehouse_date FROM cte_receipt) AS DATE) AS warehouse_date,
CAST((SELECT MIN(mo_date) FROM cte_mo) AS DATE) AS mo_date,
CAST((SELECT issue_date FROM cte_issue) AS DATE) AS issue_date
FROM erp_t8_GI.dbo.sal_order2 s WITH(NOLOCK)
INNER JOIN erp_t8_GI.dbo.sal_order1 s1 WITH(NOLOCK) ON s1.sheet_no = s.sheet_no
LEFT JOIN erp_t8_GI.dbo.bas_goods g WITH(NOLOCK) ON g.goods_no = s.goods_no
WHERE s.sheet_no = @so_no AND s.sheet_id = @so_id
AND (TRY_CONVERT(INT, s.close_type) < 900 OR s1.sheet_type = ''SODGI'');';

SET @sql = N'SELECT * FROM OPENQUERY([RDS], ''' + REPLACE(@remote_sql, '''', '''''') + N''');';
EXEC sys.sp_executesql @sql;