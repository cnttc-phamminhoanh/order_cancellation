const fs = require('node:fs/promises');
const path = require('node:path');
const { getPool } = require('../config/db');

async function getDashboard() {
  const pool = await getPool();

  const sqlPath = path.join(
    __dirname,
    '../queries/dashboard.sql'
  );

  const query = await fs.readFile(sqlPath, 'utf8');

  const start = Date.now();

  const request = pool.request();
  request.timeout = 120000;

  const result = await request.batch(query);

  const [orders = [], groups = []] = result.recordsets;

  const normalizedGroups = groups.map((group) => ({
    ...group,
    yearly: parseJson(group.yearly),
    buyers: parseJson(group.buyers),
  }));

  return {
    orders,
    groups: normalizedGroups,
    meta: {
      totalOrders: orders.length,
      totalGroups: normalizedGroups.length,
      executionMs: Date.now() - start,
    },
  };
}

function parseJson(value) {
  if (Array.isArray(value)) return value;
  if (!value) return [];

  try {
    return JSON.parse(value);
  } catch {
    throw new Error('Invalid aggregation JSON from SQL');
  }
}


async function getSoDetail(soNo, soId) {
  const fs = require('node:fs/promises');
  const path = require('node:path');
  const { getPool, sql } = require('../config/db');

  const pool = await getPool();

  const sqlPath = path.join(
    __dirname,
    '../queries/so-detail.sql'
  );

  const query = await fs.readFile(sqlPath, 'utf8');

  const request = pool.request();

  request.input('so_no', sql.VarChar(50), soNo);
  request.input('so_id', sql.Int, soId);

  request.timeout = 120000;

  const result = await request.batch(query);

  return result.recordset?.[0] || null;
}

module.exports = { getDashboard, getSoDetail };