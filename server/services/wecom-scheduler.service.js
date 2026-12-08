const cron = require('node-cron');
const { sendDailyReport } = require('./wecom-daily.service');

const TIMEZONE = 'Asia/Ho_Chi_Minh';

function getYesterdayInVietnam() {
    const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(new Date());

    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - 1);
    return date.toISOString().slice(0, 10);
}

function startWecomScheduler() {
    if (process.env.WECOM_SCHEDULER_ENABLED !== 'true') {
        console.log('[WeCom Scheduler] Disabled');
        return null;
    }

    console.log('[WeCom Scheduler] Enabled - Daily at 08:00 Asia/Ho_Chi_Minh');

    return cron.schedule('0 8 * * *', async () => {
        const reportDate = getYesterdayInVietnam();

        try {
            console.log(`[WeCom Scheduler] Sending report for ${reportDate}`);
            const result = await sendDailyReport(reportDate);
            console.log('[WeCom Scheduler] Result:', result);
        } catch (error) {
            console.error('[WeCom Scheduler] Failed:', error);
        }
    }, {
        timezone: TIMEZONE,
        noOverlap: true
    });
}

module.exports = { startWecomScheduler };