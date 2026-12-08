const fs = require('node:fs/promises');
const path = require('node:path');
const { getPool, sql } = require('../config/db');

async function getDailySoOrders(reportDate) {
  const pool = await getPool();

  const sqlPath = path.join(
    __dirname,
    '../queries/wecom-daily.sql'
  );

  const query = await fs.readFile(sqlPath, 'utf8');

  const request = pool.request();

  request.input('report_date', sql.Date, reportDate);
  request.timeout = 120000;

  const result = await request.query(query);

  return result.recordset || [];
}

module.exports = { getDailySoOrders };