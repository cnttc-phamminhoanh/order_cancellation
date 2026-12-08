const path = require('node:path');

// Đọc .env bằng đường dẫn tuyệt đối (cạnh file này), không phụ thuộc thư mục
// làm việc của PM2. Trước đây dotenv đọc theo process.cwd() nên có lần không
// tìm thấy .env, PORT rơi về số mặc định 3001 => health check 4006 thất bại.
const envPath = path.join(__dirname, '.env');
const envResult = require('dotenv').config({ path: envPath, quiet: true });

const express = require('express');
const cors = require('cors');
const { getPool } = require('./config/db');
const { startWecomScheduler } = require('./services/wecom-scheduler.service');

const app = express();

if (process.env.NODE_ENV === 'production' && !process.env.PORT) {
  console.error('[FATAL] NODE_ENV=production nhưng không có biến PORT.');
  console.error('Đặt PORT trong server/ecosystem.config.js (khuyến nghị) hoặc server/.env.');
  process.exit(1);
}

const PORT = Number(process.env.PORT) || 3001;

const HOST =
  process.env.HOST ||
  (process.env.NODE_ENV === 'production' ? '127.0.0.1' : '0.0.0.0');

app.use(cors({
  origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
}));

app.use(express.json());

// API 1: Kiểm tra Backend
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    message: 'SO Cancellation Backend is running',
    timestamp: new Date().toISOString(),
  });
});

// API 2: Kiểm tra kết nối SQL Server
app.get('/api/db-test', async (req, res) => {
  try {
    const pool = await getPool();

    const result = await pool.request().query(`
      SELECT
        DB_NAME() AS database_name,
        GETDATE() AS server_time
    `);

    res.json({
      success: true,
      message: 'SQL Server connected successfully',
      data: result.recordset[0],
    });
  } catch (error) {
    console.error('Database connection failed:', error);

    res.status(503).json({
      success: false,
      message: 'Cannot connect to SQL Server',
    });
  }
});

// API 3: Kiểm tra truy cập dữ liệu ERP T8
app.get('/api/erp-test', async (req, res) => {
  try {
    const pool = await getPool();

    const result = await pool.request().query(`
      SELECT TOP (1)
        sheet_no,
        sheet_date
      FROM [RDS].erp_t8_GI.dbo.sal_order1
      WHERE sheet_type IN ('SOGI', 'SOCGI')
      ORDER BY sheet_date DESC
    `);

    res.json({
      success: true,
      message: 'ERP T8 data access successful',
      data: result.recordset,
    });
  } catch (error) {
    console.error('ERP access failed:', error.message);

    res.status(503).json({
      success: false,
      message: 'Cannot access ERP T8 data'
    });
  }
});

// API 4: SO Dashboard
const soRoutes = require('./routes/so.routes');
app.use('/api/so', soRoutes);

// API 404 - BẮT BUỘC ĐẶT SAU CÁC API
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'API endpoint not found',
  });
});


app.listen(PORT, HOST, () => {
  const envStatus = envResult.error
    ? `KHÔNG đọc được (${envResult.error.code || envResult.error.message})`
    : 'đã đọc';

  console.log('=================================');
  console.log('SO Cancellation Backend');
  console.log(`Server: http://${HOST}:${PORT}`);
  console.log(`NODE_ENV: ${process.env.NODE_ENV || 'development'}`);
  console.log(`Env file: ${envStatus} — ${envPath}`);
  console.log('=================================');
  startWecomScheduler();
});
