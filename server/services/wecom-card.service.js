const https = require('node:https');

const CARD_IMAGE_URL =
  'https://res.cloudinary.com/wkz2nk1s/image/upload/f_auto,q_auto/so-report-cat';

function safeText(value) {
  return String(value ?? '-').replace(/\s+/g, ' ').trim() || '-';
}

function formatQty(value) {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2
  }).format(Number(value) || 0);
}

function buildSoCards(orders, reportDate) {
    const totalQty = orders.reduce(
        (sum, order) => sum + (Number(order.order_qty) || 0),
        0
    );
    const totalReducedQty = orders.reduce(
        (sum, order) => sum + (Number(order.reduce_qty) || 0),
        0
    );

    const sumCost = (field) => {
        const values = orders
            .map(order => order[field])
            .filter(value => value !== null && value !== undefined && Number.isFinite(Number(value)));

        if (values.length === 0) return null;

        return values.reduce((sum, value) => sum + Number(value), 0);
    };

    const materialCost = sumCost('material_cost');
    const lbCost = sumCost('lb_cost');

    const formatUSD = value =>
    value === null
        ? 'N/A'
        : new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: 'USD'
        }).format(value);
    const closeTypeCounts = new Map();
    for (const order of orders) {
    const type = safeText(order.close_type);
    closeTypeCounts.set(
        type,
        (closeTypeCounts.get(type) || 0) + 1
    );
    }
    const closeTypeSummary = [...closeTypeCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([type, count]) => ({
            title: `${type}  |  ${count} SO`
    }));

    return {
        msgtype: 'template_card',
        template_card: {
            card_type: 'news_notice',
            main_title: {
                title: 'SO Daily Report',
                desc: reportDate
            },
            card_image: {
                url: CARD_IMAGE_URL,
                aspect_ratio: 2.25
            },
            vertical_content_list: [
                {
                    title: `📊 TOTAL SO: ${orders.length}`
                },
                ...closeTypeSummary.slice(0, 3)
            ],
            horizontal_content_list: [
                {
                    keyname: 'ORDER QTY',
                    value: formatQty(totalQty)
                },
                {
                    keyname: 'REDUCED QTY',
                    value: formatQty(totalReducedQty)
                },
                {
                    keyname: 'MATERIAL COST',
                    value: formatUSD(materialCost)
                },
                {
                    keyname: 'LB COST',
                    value: formatUSD(lbCost)
                }
            ],
            card_action: {
                type: 1,
                url: process.env.SO_DASHBOARD_URL || 'http://172.18.1.12:8085/'
            },
            jump_list: [
            {
                type: 1,
                title: '📄 View Details / 查看详情',
                url: process.env.SO_DASHBOARD_URL || 'http://172.18.1.12:8085/'
            }
            ]
        }
    };
}

module.exports = { buildSoCards };