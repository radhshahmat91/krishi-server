const catchAsync = require('../../utils/catchAsync');
const service = require('./payment.service');

exports.success = catchAsync(async (req, res) => {
  const { outcome, order } = await service.settleSuccess(req.body);
  const base = service.clientUrl();
  if (outcome === 'invalid') {
    return res.redirect(`${base}/payment/fail?tranId=${order.tranId}&batchId=${order.batchId}`);
  }
  const reason = outcome === 'sold-out-refund' || outcome === 'refund-pending' ? '&reason=sold-out-refund' : '';
  return res.redirect(`${base}/payment/success?tranId=${order.tranId}${reason}`);
});

exports.fail = catchAsync(async (req, res) => {
  const order = await service.settleFailure(req.body, 'fail');
  const q = order ? `?tranId=${order.tranId}&batchId=${order.batchId}` : '';
  res.redirect(`${service.clientUrl()}/payment/fail${q}`);
});

exports.cancel = catchAsync(async (req, res) => {
  const order = await service.settleFailure(req.body, 'cancel');
  const q = order ? `?tranId=${order.tranId}&batchId=${order.batchId}` : '';
  res.redirect(`${service.clientUrl()}/payment/cancel${q}`);
});

exports.ipn = catchAsync(async (req, res) => {
  try {
    if (req.body?.status === 'VALID') await service.settleSuccess(req.body);
    else if (req.body?.status === 'FAILED') await service.settleFailure(req.body, 'fail');
    else if (req.body?.status === 'CANCELLED') await service.settleFailure(req.body, 'cancel');
  } catch (err) {
    console.error('IPN handling error:', err.message);
  }
  res.json({ success: true });
});

exports.my = catchAsync(async (req, res) => {
  res.json({ success: true, data: await service.myPayments(req.user.email) });
});
