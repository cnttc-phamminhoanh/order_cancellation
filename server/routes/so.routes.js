const express = require('express');
const router = express.Router();

const soController = require('../controllers/so.controller');

router.get('/dashboard', soController.getDashboard);
router.get('/:soNo/:soId', soController.getSoDetail);

module.exports = router;