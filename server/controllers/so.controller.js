const soService = require('../services/so.service');

async function getDashboard(req, res) {
  try {
    const data = await soService.getDashboard();

    res.json({
      success: true,
      data,
    });
  } catch (error) {
    console.error('Dashboard API failed:', error);

    res.status(500).json({
      success: false,
      message: 'Failed to load SO dashboard',
    });
  }
}


async function getSoDetail(req, res) {
  try {
    const { soNo, soId } = req.params;

    if (
      !/^[A-Za-z0-9_-]{1,50}$/.test(soNo) ||
      !/^[1-9]\d*$/.test(soId) ||
      !Number.isSafeInteger(Number(soId)) ||
      Number(soId) > 2147483647
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid SO No or SO ID'
      });
    }

    const data = await soService.getSoDetail(
      soNo,
      Number(soId)
    );

    if (!data) {
      return res.status(404).json({
        success: false,
        message: 'SO not found'
      });
    }

    return res.json({
      success: true,
      data
    });
  } catch (error) {
    console.error('SO Detail API failed:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to load SO detail'
    });
  }
}

module.exports = { getDashboard, getSoDetail };