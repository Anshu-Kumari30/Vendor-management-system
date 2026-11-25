const express = require('express');
const multer = require('multer');
const User = require('../models/User');
const { verify_token, isSeciRole, canEditFiles } = require('../middleware/auth');
const { Invoice, PaymentTerm, InvoiceWindow } = require('../models/VendorTabs');
const router = express.Router();
const upload = multer({ dest: 'uploads/' });

router.use(verify_token);

function vendorOnly(req, res, next) {
  if (req.user.role !== 'vendor') return res.status(403).json({ error: 'Vendor access required' });
  next();
}

function seciEditor(req, res, next) {
  if (!isSeciRole(req.user) || !canEditFiles(req.user)) {
    return res.status(403).json({ error: 'SECI edit access required' });
  }
  next();
}

// ==================== PAYMENT TERMS ====================

// Get payment terms for current vendor
router.get('/payment-terms', vendorOnly, async (req, res) => {
  try {
    const paymentTerm = await PaymentTerm.findOne({ where: { vendorId: req.user.id } });
    res.json(paymentTerm || {});
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Create or update payment terms
router.post('/payment-terms', vendorOnly, async (req, res) => {
  try {
    const { paymentFrequency, gstRate, currentQuarterlyReference } = req.body;
    
    let paymentTerm = await PaymentTerm.findOne({ where: { vendorId: req.user.id } });
    
    if (paymentTerm) {
      paymentTerm.paymentFrequency = paymentFrequency;
      paymentTerm.gstRate = gstRate;
      paymentTerm.currentQuarterlyReference = currentQuarterlyReference;
      await paymentTerm.save();
    } else {
      paymentTerm = await PaymentTerm.create({
        vendorId: req.user.id,
        paymentFrequency,
        gstRate,
        currentQuarterlyReference
      });
    }
    
    res.json({ message: 'Payment terms saved', paymentTerm });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ==================== INVOICE WINDOWS ====================

// Get all invoice windows for current vendor
router.get('/invoice-windows', vendorOnly, async (req, res) => {
  try {
    const windows = await InvoiceWindow.findAll({ 
      where: { vendorId: req.user.id },
      order: [['createdAt', 'DESC']]
    });
    res.json(windows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Get single invoice window
router.get('/invoice-windows/:id', vendorOnly, async (req, res) => {
  try {
    const window = await InvoiceWindow.findOne({ 
      where: { id: req.params.id, vendorId: req.user.id } 
    });
    if (!window) return res.status(404).json({ error: 'Invoice window not found' });
    res.json(window);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Create invoice window
router.post('/invoice-windows', vendorOnly, async (req, res) => {
  try {
    const { period, technical, hrIr, status, startDate, endDate } = req.body;
    
    const window = await InvoiceWindow.create({
      vendorId: req.user.id,
      period,
      technical,
      hrIr,
      status: status || 'open',
      startDate,
      endDate
    });
    
    res.status(201).json({ message: 'Invoice window created', window });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Update invoice window
router.put('/invoice-windows/:id', vendorOnly, async (req, res) => {
  try {
    const { period, technical, hrIr, status, startDate, endDate } = req.body;
    
    const window = await InvoiceWindow.findOne({ 
      where: { id: req.params.id, vendorId: req.user.id } 
    });
    
    if (!window) return res.status(404).json({ error: 'Invoice window not found' });
    
    window.period = period;
    window.technical = technical;
    window.hrIr = hrIr;
    window.status = status;
    window.startDate = startDate;
    window.endDate = endDate;
    await window.save();
    
    res.json({ message: 'Invoice window updated', window });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Delete invoice window
router.delete('/invoice-windows/:id', vendorOnly, async (req, res) => {
  try {
    const window = await InvoiceWindow.findOne({ 
      where: { id: req.params.id, vendorId: req.user.id } 
    });
    
    if (!window) return res.status(404).json({ error: 'Invoice window not found' });
    
    await window.destroy();
    res.json({ message: 'Invoice window deleted' });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ==================== INVOICES ====================

// Vendor sees only their invoices. SECI roles (and checker) see every vendor submission.
router.get('/invoices', async (req, res) => {
  try {
    const where = {};
    if (req.user.role === 'vendor') where.vendorId = req.user.id;
    else if (!['admin', 'reviewer', 'approver', 'hod', 'checker'].includes(req.user.role)) return res.status(403).json({ error: 'Access denied' });

    const invoices = await Invoice.findAll({ where, order: [['createdAt', 'DESC']] });
    if (req.user.role === 'vendor') return res.json(invoices);

    const vendors = await User.findAll({ attributes: ['id', 'name', 'email'] });
    const vendorMap = Object.fromEntries(vendors.map(v => [v.id, v]));
    res.json(invoices.map(inv => {
      const row = inv.toJSON();
      const vendor = vendorMap[row.vendorId];
      row.vendorName = vendor ? vendor.name : 'Vendor';
      row.vendorEmail = vendor ? vendor.email : '';
      return row;
    }));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Get single invoice
router.get('/invoices/:id', async (req, res) => {
  try {
    const where = { id: req.params.id };
    if (req.user.role === 'vendor') where.vendorId = req.user.id;
    else if (!isSeciRole(req.user)) return res.status(403).json({ error: 'Access denied' });
    const invoice = await Invoice.findOne({ where });
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
    res.json(invoice);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Create/Submit invoice (vendor file submission)
router.post('/invoices', vendorOnly, upload.single('file'), async (req, res) => {
  try {
    if (!canEditFiles(req.user)) {
      return res.status(403).json({ error: 'View access cannot submit invoices' });
    }
    const { 
      invoiceNo, 
      amount, 
      date, 
      remarks,
      selectedPeriod,
      invoiceDate,
      invoicePeriod,
      invoiceBaseAmount,
      taxAmount,
      periodStart,
      periodEnd
    } = req.body;
    
    const invoice = await Invoice.create({
      vendorId: req.user.id,
      invoiceNo,
      amount,
      date,
      remarks,
      selectedPeriod,
      invoiceDate,
      invoicePeriod,
      invoiceBaseAmount,
      taxAmount,
      periodStart: periodStart || null,
      periodEnd: periodEnd || null,
      fileName: req.file ? req.file.originalname : (req.body.fileName || null),
      filePath: req.file ? req.file.path : null,
      financeStatus: 'not_yet_paid',
      status: 'pending'
    });
    
    res.status(201).json({ message: 'Invoice submitted successfully', invoice });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Update invoice (only if pending)
router.put('/invoices/:id', vendorOnly, async (req, res) => {
  try {
    if (!canEditFiles(req.user)) {
      return res.status(403).json({ error: 'View access cannot update invoices' });
    }
    const invoice = await Invoice.findOne({ 
      where: { id: req.params.id, vendorId: req.user.id } 
    });
    
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
    
    if (invoice.status !== 'pending' && invoice.status !== 'rejected') {
      return res.status(400).json({ error: 'Only a pending or returned invoice can be updated' });
    }
    
    const { 
      invoiceNo, 
      amount, 
      date, 
      remarks,
      selectedPeriod,
      invoiceDate,
      invoicePeriod,
      invoiceBaseAmount,
      taxAmount
    } = req.body;
    
    invoice.invoiceNo = invoiceNo;
    invoice.amount = amount;
    invoice.date = date;
    invoice.remarks = remarks;
    invoice.selectedPeriod = selectedPeriod;
    invoice.invoiceDate = invoiceDate;
    invoice.invoicePeriod = invoicePeriod;
    invoice.invoiceBaseAmount = invoiceBaseAmount;
    invoice.taxAmount = taxAmount;
    if (req.body.periodStart) invoice.periodStart = req.body.periodStart;
    if (req.body.periodEnd) invoice.periodEnd = req.body.periodEnd;
    if (invoice.status === 'rejected') invoice.status = 'pending';
    await invoice.save();
    
    res.json({ message: 'Invoice updated', invoice });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Delete invoice (only if pending)
router.post('/invoices/:id/decision', seciEditor, async (req, res) => {
  try {
    const invoice = await Invoice.findByPk(req.params.id);
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
    if (invoice.status !== 'pending') {
      return res.status(400).json({ error: 'Only a submitted invoice can be accepted or rejected' });
    }
    if (req.body.decision === 'reject') {
      invoice.status = 'rejected';
      invoice.rejectionRemarks = req.body.remarks || 'Returned to vendor';
      invoice.financeStatus = 'not_yet_paid';
    } else if (req.body.decision === 'accept') {
      invoice.status = 'approved';
      invoice.financeStatus = 'not_yet_paid';
      invoice.invoiceApprovedDate = req.body.invoiceApprovedDate || new Date().toISOString().slice(0, 10);
    } else {
      return res.status(400).json({ error: 'Decision must be accept or reject' });
    }
    await invoice.save();
    res.json({ message: req.body.decision === 'accept' ? 'Invoice accepted. Finance notified.' : 'Invoice returned to vendor', invoice });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/invoices/:id/finance', seciEditor, async (req, res) => {
  try {
    const invoice = await Invoice.findByPk(req.params.id);
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
    if (invoice.status !== 'approved' && invoice.status !== 'paid') {
      return res.status(400).json({ error: 'Finance can update payment only after SECI accepts the invoice' });
    }
    const paid = req.body.financeStatus === 'paid';
    invoice.financeStatus = paid ? 'paid' : 'not_yet_paid';
    invoice.status = paid ? 'paid' : 'approved';
    if (paid) {
      invoice.referenceNumber = req.body.referenceNumber || null;
      invoice.paymentDate = req.body.paymentDate || null;
      invoice.amountPaid = req.body.amountPaid === '' || req.body.amountPaid == null ? null : req.body.amountPaid;
      invoice.deduction = req.body.deduction === '' || req.body.deduction == null ? null : req.body.deduction;
      invoice.deductionRemarks = req.body.deductionRemarks || null;
      invoice.retention = req.body.retention === '' || req.body.retention == null ? null : req.body.retention;
      invoice.retentionRemarks = req.body.retentionRemarks || null;
      invoice.contractAmount = req.body.contractAmount === '' || req.body.contractAmount == null ? null : req.body.contractAmount;
      invoice.taxableTotalAmount = req.body.taxableTotalAmount === '' || req.body.taxableTotalAmount == null ? null : req.body.taxableTotalAmount;
      invoice.paymentUtr = req.body.paymentUtr || null;
      invoice.invoiceApprovedDate = req.body.invoiceApprovedDate || invoice.invoiceApprovedDate;
    }
    await invoice.save();
    res.json({ message: paid ? 'Invoice marked paid' : 'Finance status set to not yet paid', invoice });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/invoices/:id', vendorOnly, async (req, res) => {
  try {
    if (!canEditFiles(req.user)) {
      return res.status(403).json({ error: 'View access cannot delete invoices' });
    }
    const invoice = await Invoice.findOne({ 
      where: { id: req.params.id, vendorId: req.user.id } 
    });
    
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
    
    if (invoice.status !== 'pending' && invoice.status !== 'rejected') {
      return res.status(400).json({ error: 'Cannot delete an invoice that SECI has already accepted' });
    }
    
    await invoice.destroy();
    res.json({ message: 'Invoice deleted' });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ==================== CALENDAR ====================

// Get calendar events for a period (invoice windows)
router.get('/calendar', vendorOnly, async (req, res) => {
  try {
    const { period } = req.query;
    
    const whereClause = { vendorId: req.user.id };
    if (period) {
      whereClause.period = period;
    }
    
    const windows = await InvoiceWindow.findAll({ 
      where: whereClause,
      order: [['startDate', 'ASC']]
    });
    
    // Format for calendar display
    const events = windows.map(w => ({
      id: w.id,
      title: w.period,
      start: w.startDate,
      end: w.endDate,
      technical: w.technical,
      hrIr: w.hrIr,
      status: w.status
    }));
    
    res.json(events);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/invoices/:id/file', async (req, res) => {
  try {
    const where = { id: req.params.id };
    if (req.user.role === 'vendor') where.vendorId = req.user.id;
    else if (!isSeciRole(req.user)) return res.status(403).json({ error: 'Access denied' });
    const invoice = await Invoice.findOne({ where });
    if (!invoice || !invoice.filePath) return res.status(404).json({ error: 'File not found' });
    res.download(invoice.filePath, invoice.fileName || 'invoice-file');
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;