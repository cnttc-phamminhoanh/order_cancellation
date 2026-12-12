const https = require('node:https');

const MAX_MESSAGE_LENGTH = 3500;

function safeText(value) {
  return String(value ?? '-')
    .replace(/\r?\n/g, ' ')
    .trim() || '-';
}

function buildMessages(orders, reportDate) {
  const dashboardUrl =
    process.env.SO_DASHBOARD_URL || 'http://172.18.1.12:8085/';

  const separator = '───────────────────────────────────────';

  const lines = [
    '# <font color="warning">⚠️ CANCELLED ORDERS</font>',
    `🗓️ Date: ${reportDate}\u3000\u3000                  **📊 TOTAL SO: ${orders.length}**`,
    '',
    separator,
    ''
  ];

  orders.slice(0, 5).forEach((order, index) => {
    const reason = safeText(order.reason);

    lines.push(
      `<font color="warning">**${String(index + 1).padStart(2, '0')}.**</font> ` +
      `${safeText(order.so_no)}/${safeText(order.so_id)}` +
      ` · ${safeText(order.cust_style)}` +
      ` · ${reason}`
    );
  });

  lines.push(
    '',
    separator,
    '',
    `[📄 View Details / 查看详情](${dashboardUrl})`
  );

  const content = lines.join('\n');

  if (Buffer.byteLength(content, 'utf8') > MAX_MESSAGE_LENGTH) {
    throw new Error('WeCom report exceeds message limit');
  }

  return [content];
}

function sendMarkdown(content) {
  const webhook = process.env.WECOM_WEBHOOK_URL;

  if (!webhook) {
    return Promise.reject(new Error('Missing WECOM_WEBHOOK_URL'));
  }

  const url = new URL(webhook);

  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'qyapi.weixin.qq.com' ||
    url.pathname !== '/cgi-bin/webhook/send'
  ) {
    return Promise.reject(new Error('Invalid WeCom webhook URL'));
  }

  const payload = JSON.stringify({
    msgtype: 'markdown',
    markdown: { content }
  });

  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload)
        },
        timeout: 10000
      },
      (res) => {
        let body = '';

        res.on('data', (chunk) => {
          body += chunk;
        });

        res.on('end', () => {
          try {
            const result = JSON.parse(body);

            if (res.statusCode !== 200 || result.errcode !== 0) {
              reject(new Error(
                `WeCom send failed: HTTP ${res.statusCode}, code ${result.errcode}`
              ));
              return;
            }

            resolve(result);
          } catch {
            reject(new Error('Invalid WeCom response'));
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('WeCom request timeout'));
    });

    req.on('error', reject);
    req.end(payload);
  });
}

module.exports = {
  buildMessages,
  sendMarkdown
};