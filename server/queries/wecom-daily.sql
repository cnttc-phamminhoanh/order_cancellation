SET NOCOUNT ON;
SELECT s.so_no, s.so_id, s.cust_style, s.reason
FROM OPENQUERY([RDS], 'SELECT so.sheet_no AS so_no, so.sheet_id AS so_id, g.bar_no AS cust_style,
    so1.rem AS reason, so.close_date AS event_date FROM erp_t8_GI.dbo.sal_order2 so WITH(NOLOCK)
    INNER JOIN erp_t8_GI.dbo.sal_order1 so1 WITH(NOLOCK) ON so.sheet_no = so1.sheet_no
    LEFT JOIN erp_t8_GI.dbo.bas_goods g WITH(NOLOCK) ON g.goods_no = so.goods_no
    WHERE (so.close_type IS NOT NULL AND so.close_type NOT LIKE ''%[^0-9]%''
        AND LEN(so.close_type) BETWEEN 1 AND 3 AND TRY_CAST(so.close_type AS INT) < 900)
        OR so1.sheet_type = ''SODGI''') s
WHERE s.event_date >= @report_date AND s.event_date < DATEADD(DAY, 1, @report_date)
ORDER BY s.event_date DESC, s.so_no, s.so_id;