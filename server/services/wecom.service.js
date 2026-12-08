const https = require('node:https');

const MAX_MESSAGE_LENGTH = 3500;

function safeText(value) {
  return String(value ?? '-')
    .replace(/\r?\n/g, ' ')
    .trim() || '-';
}

function formatQty(value) {
  const qty = Number(value);
  return Number.isFinite(qty)
    ? new Intl.NumberFormat('en-US', {
        maximumFractionDigits: 2,
      }).format(qty)
    : '-';
}

function groupOrders(orders) {
  const groups = new Map();

  for (const order of orders) {
    const code = safeText(order.close_type);
    const name = safeText(order.close_type_desc);
    const key = code;

    if (!groups.has(key)) {
      groups.set(key, { name, orders: [] });
    }

    groups.get(key).orders.push(order);
  }

  return [...groups.values()];
}

function formatOrder(order, index) {
  return [
    `**${String(index).padStart(2, '0')}. SO: ${safeText(order.so_no)}/${safeText(order.so_id)}**`,
    `> PO No: ${safeText(order.po_no)}`,
    `> Buyer: ${safeText(order.buyer)}`,
    `> Closed By: ${safeText(order.closed_by)}`
  ].join('\n');
}

function buildMessages(orders, reportDate) {
  const groups = groupOrders(orders);
  const header = [
    '**📋 SO DETAILS**',
    `Date: ${reportDate}`,
    '──────────────────────────────'
    ].join('\n');

  const messages = [];
  let current = header;

  const byteLength = (value) =>
    Buffer.byteLength(value, 'utf8');

  for (const group of groups) {
    let index = 0;
    const groupTitle = `\n\n🔴 <font color="warning">**${group.name}**</font>`;

    let needGroupTitle = true;

    for (const order of group.orders) {
      index++;

      const detail = `\n\n${formatOrder(order, index)}`;

      let addition =
        (needGroupTitle ? groupTitle : '') + detail;

      if (
        byteLength(current + addition) >
        MAX_MESSAGE_LENGTH
      ) {
        if (current === header) {
          throw new Error(
            `SO ${order.so_no}/${order.so_id} exceeds message limit`
          );
        }

        messages.push(current);
        current = header;
        needGroupTitle = true;
        addition = groupTitle + detail;
      }

      if (
        byteLength(current + addition) >
        MAX_MESSAGE_LENGTH
      ) {
        throw new Error(
          `SO ${order.so_no}/${order.so_id} exceeds message limit`
        );
      }

      current += addition;
      needGroupTitle = false;
    }
  }

  if (current !== header || messages.length === 0) {
    messages.push(current);
  }

  return messages;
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
    markdown: { content },
  });

  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
        timeout: 10000,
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
    req.write(payload);
    req.end();
  });
}

module.exports = {
  buildMessages,
  sendMarkdown,
};