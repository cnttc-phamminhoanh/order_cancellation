
import React from 'react';
import * as ReactDOM from 'react-dom/client';
import * as XLSX from 'xlsx';

import './styles.css';

window.React = React;
window.ReactDOM = ReactDOM;
window.XLSX = XLSX;

window.TWEAK_DEFAULTS = {
  palette: 'rank',
  yearWindow: '5',
  density: 'regular',
};

function toIsoDate(value) {
  if (!value) return '';

  const text = String(value);

  // SQL API: DD/MM/YYYY
  const match = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);

  if (match) {
    return `${match[3]}-${match[2]}-${match[1]}`;
  }

  return text.slice(0, 10);
}

function toNumber(value) {
  return value == null || value === '' ? 0 : Number(value);
}

function buildDashboard(orders) {
  const detail = orders.map((row) => ({
    ...row,

    // Giữ SO ID thực tế
    so_line: `${row.so_no}/${row.so_id}`,

    // Các tên trường mà giao diện Feishu đang sử dụng
    sheet_qty: toNumber(row.order_qty),
    out_qty: toNumber(row.ship_qty),
    close_user_name: row.closed_by,
    so_created_date: toIsoDate(row.so_date),

    // Feishu dùng so_date làm ngày đóng
    so_date: toIsoDate(row.close_date),

    // Giữ ngày đóng gốc cho phần thống kê
    close_date: row.close_date,

    // Không thay đổi dấu chi phí
    material_cost: row.material_cost,
    lb_cost: row.lb_cost,
  }));

  const groups = new Map();

  for (const row of detail) {
    const type = row.close_type || 'Unknown';

    if (!groups.has(type)) {
      groups.set(type, {
        close_type: type,
        rows: [],
        years: new Map(),
        buyers: new Map(),
      });
    }

    const group = groups.get(type);
    group.rows.push(row);

    const year = row.close_date
      ? String(row.close_date).slice(-4)
      : '';

    if (year) {
      if (!group.years.has(year)) {
        group.years.set(year, {
          year: Number(year),
          count: 0,
        });
      }
      group.years.get(year).count++;
    }

    const buyer = row.buyer || 'Unknown';

    if (!group.buyers.has(buyer)) {
      group.buyers.set(buyer, {
        name: buyer,
        count: 0,
      });
    }

    group.buyers.get(buyer).count++;
  }

  const close_type_cards = Array.from(groups.values()).map((g) => ({
    close_type: g.close_type,
    total_count: g.rows.length,
    total_qty: g.rows.reduce(
      (sum, r) => sum + toNumber(r.order_qty), 0
    ),
    yearly: Array.from(g.years.values()),
    top_buyers: Array.from(g.buyers.values())
      .sort((a, b) => b.count - a.count),
  }));

  close_type_cards.sort(
    (a, b) => b.total_count - a.total_count
  );

  return {
    overview: {
      total_orders: detail.length,
      num_close_types: close_type_cards.length,
    },
    detail,
    close_type_cards,
  };
}

function hideLoading() {
  const loading = document.getElementById('so-loading');
  if (!loading) return;

  loading.style.opacity = '0';
  loading.style.pointerEvents = 'none';

  setTimeout(() => {
    loading.remove();
  }, 350);
}

async function bootstrap() {
  const response = await fetch('/api/so/dashboard');

  if (!response.ok) {
    throw new Error(`Dashboard API HTTP ${response.status}`);
  }

  const json = await response.json();

  if (
    !json.success ||
    !json.data ||
    !Array.isArray(json.data.orders)
  ) {
    throw new Error('Invalid dashboard API response');
  }

  // Nạp dữ liệu thật trước khi khởi tạo core.jsx
  window.DASH_DATA = buildDashboard(json.data.orders);

  console.log('[ERP] Dashboard loaded', {
    orders: window.DASH_DATA.detail.length,
    groups: window.DASH_DATA.close_type_cards.length,
  });

  await import('./legacy/so-api.js');
  await import('./legacy/tweaks-panel.jsx');
  await import('./legacy/core.jsx');
  await import('./legacy/cards.jsx');
  await import('./legacy/table.jsx');
  await import('./legacy/drawer.jsx');
  await import('./legacy/app.jsx');
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      hideLoading();
    });
  });
}

bootstrap().catch((error) => {
  console.error('Application startup failed:', error);

  const loading = document.getElementById('so-loading');
  const root = document.getElementById('root');

  if (root) {
    root.textContent = '';
  }

  if (!loading) return;

  // Dừng thanh Loading khi API gặp lỗi.
  const progress = loading.querySelector('.so-loading-progress');

  if (progress) {
    progress.style.display = 'none';
  }

  // Chỉ hiển thị nút thử lại, không có thông báo chữ.
  if (!loading.querySelector('#so-retry')) {
    const button = document.createElement('button');

    button.id = 'so-retry';
    button.type = 'button';
    button.textContent = '↻';

    button.setAttribute('aria-label', 'Thử tải lại dữ liệu');
    button.title = 'Thử lại';

    Object.assign(button.style, {
      marginTop: '24px',
      width: '44px',
      height: '44px',
      border: 'none',
      borderRadius: '50%',
      background: '#2563eb',
      color: '#fff',
      fontSize: '24px',
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
    });

    button.addEventListener('click', () => {
      window.location.reload();
    });

    loading.querySelector('.so-loading-content')?.appendChild(button);
  }
});
