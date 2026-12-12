const { getDailySoOrders } = require('./wecom-report.service');
const { buildMessages, sendMarkdown } = require('./wecom.service');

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
  const messages = buildMessages(orders, displayDate);

  if (messages.length !== 1) {
    throw new Error('Daily report must contain exactly one message');
  }

  await sendMarkdown(messages[0]);

  return {
    reportDate,
    totalSO: orders.length,
    sent: 1
  };
}

module.exports = { sendDailyReport };