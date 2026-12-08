const https = require('node:https');

const { getDailySoOrders } = require('./wecom-report.service');
const { buildSoCards } = require('./wecom-card.service');
const { buildMessages, sendMarkdown } = require('./wecom.service');

async function sendCard(card) {
  const webhook = process.env.WECOM_WEBHOOK_URL;

  if (!webhook) {
    throw new Error('Missing WECOM_WEBHOOK_URL');
  }

  const url = new URL(webhook);

  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'qyapi.weixin.qq.com' ||
    url.pathname !== '/cgi-bin/webhook/send'
  ) {
    throw new Error('Invalid WeCom webhook URL');
  }

  const payload = JSON.stringify(card);

  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      method: 'POST',
      timeout: 10000,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    }, res => {
      let body = '';

      res.on('data', chunk => body += chunk);

      res.on('end', () => {
        try {
          const result = JSON.parse(body);

          if (res.statusCode !== 200 || result.errcode !== 0) {
            return reject(
              new Error(`WeCom card failed: ${result.errcode}`)
            );
          }

          resolve(result);
        } catch {
          reject(new Error('Invalid WeCom response'));
        }
      });
    });

    req.on('timeout', () => req.destroy(new Error('WeCom timeout')));
    req.on('error', reject);
    req.end(payload);
  });
}

async function sendDailyReport(reportDate) {
  const orders = await getDailySoOrders(reportDate);

  if (orders.length === 0) {
    return {
      reportDate,
      totalSO: 0,
      sent: 0
    };
  }

  const displayDate = reportDate.split('-').reverse().join('/');

  const card = buildSoCards(orders, displayDate);
  const messages = buildMessages(orders, displayDate);

  await sendCard(card);

  for (const message of messages) {
    await sendMarkdown(message);
  }

  return {
    reportDate,
    totalSO: orders.length,
    sent: 1 + messages.length
  };
}

module.exports = { sendDailyReport };