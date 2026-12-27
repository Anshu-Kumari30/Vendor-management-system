const express = require('express');
const multer = require('multer');
const path = require('path');
const mime = require('mime');
const User = require('../models/User');
const { verify_token, isSeciRole, canEditFiles, ACCEPTOR_ROLES } = require('../middleware/auth');
const { Invoice, InvoiceMovement, PaymentTerm, InvoiceWindow } = require('../models/VendorTabs');
const VendorContract = require('../models/VendorContract');
const Contract = require('../models/Contract');
const { checkAndSetContractComplete } = require('./admin');
const router = express.Router();
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, 'uploads/'),
    filename: (req, file, cb) => {
      const unique = Date.now() + '-' + Math.round(Math.random() * 1e9);
      cb(null, file.fieldname + '-' + unique + path.extname(file.originalname));
    }
  })
});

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

function financeEditor(req, res, next) {
  const seciRoles = ['admin', 'reviewer', 'approver', 'hod'];
  const allowedRoles = [...new Set([...seciRoles, ...ACCEPTOR_ROLES])];
  if (!allowedRoles.includes(req.user.role) || !canEditFiles(req.user)) {
    return res.status(403).json({ error: 'Finance edit access required' });
  }
  next();
}

// Helper to record invoice movement
async function recordMovement(invoiceId, action, fromStatus, toStatus, req, remarks, metadata) {
  try {
    await InvoiceMovement.create({
      invoiceId,
      action,
      fromStatus,
      toStatus,
      performedBy: req.user ? (req.user.name || req.user.email) : 'system',
      performedByRole: req.user ? req.user.role : 'system',
      remarks: remarks || null,
      metadata: metadata || null
    });
  } catch (e) {
    console.warn('Failed to record invoice movement:', e.message);
  }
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
    console.warn('GET /invoices DB fallback:', e.message);
    res.json([]);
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
    if (req.user.role === 'vendor') {
      where.vendorId = req.user.id;
      const mappings = await VendorContract.findAll({ where: { vendorId: req.user.id } });
      const contractIds = mappings.map(m => m.contractId);
      if (contractIds.length === 0) return res.json([]);
      const assignedContracts = await Contract.findAll({ where: { id: contractIds }, attributes: ['contractNo'] });
      const contractNos = assignedContracts.map(c => c.contractNo).filter(Boolean);
      if (contractNos.length === 0) return res.json([]);
      where.contractNo = contractNos;
    } else if (!['admin', 'reviewer', 'approver', 'hod', 'checker', 'acceptor'].includes(req.user.role)) return res.status(403).json({ error: 'Access denied' });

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
    else if (!['admin', 'reviewer', 'approver', 'hod', 'checker', 'acceptor'].includes(req.user.role)) return res.status(403).json({ error: 'Access denied' });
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
      selectedPeriodLabel,
      invoiceDate,
      invoicePeriod,
      invoiceBaseAmount,
      taxAmount,
      gstRate,
      periodStart,
      periodEnd,
      contractNo
    } = req.body;
    
    const invoice = await Invoice.create({
      vendorId: req.user.id,
      contractNo,
      invoiceNo,
      amount,
      date,
      remarks,
      selectedPeriod: selectedPeriodLabel || selectedPeriod,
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
    
    const storedFileUrl = invoice.filePath ? ('/uploads/' + path.basename(invoice.filePath)) : null;
    await recordMovement(invoice.id, 'submitted', null, 'pending', req, 'Invoice submitted by vendor', {
      selectedPeriod: selectedPeriodLabel || selectedPeriod,
      serviceStartDate: periodStart || null,
      serviceEndDate: periodEnd || null,
      contractNo,
      invoiceNo,
      taxableValue: invoiceBaseAmount,
      gstRate: gstRate || null,
      gstAmount: taxAmount,
      totalInvoiceValue: amount,
      fileName: invoice.fileName,
      fileUrl: storedFileUrl
    });

    res.status(201).json({ message: 'Invoice submitted successfully', invoice });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Update / Resubmit invoice (only if pending or rejected)
router.put('/invoices/:id', vendorOnly, upload.single('file'), async (req, res) => {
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
    
    const prevStatus = invoice.status;
    const { 
      invoiceNo, 
      amount, 
      date, 
      remarks,
      selectedPeriod,
      selectedPeriodLabel,
      invoiceDate,
      invoicePeriod,
      invoiceBaseAmount,
      taxAmount,
      gstRate,
      periodStart,
      periodEnd,
      contractNo
    } = req.body;
    
    invoice.invoiceNo = invoiceNo;
    invoice.amount = amount;
    invoice.date = date;
    invoice.remarks = remarks;
    invoice.selectedPeriod = selectedPeriodLabel || selectedPeriod;
    invoice.invoiceDate = invoiceDate;
    invoice.invoicePeriod = invoicePeriod;
    invoice.invoiceBaseAmount = invoiceBaseAmount;
    invoice.taxAmount = taxAmount;
    if (contractNo !== undefined) invoice.contractNo = contractNo;
    if (periodStart) invoice.periodStart = periodStart;
    if (periodEnd) invoice.periodEnd = periodEnd;
    if (req.file) {
      invoice.fileName = req.file.originalname;
      invoice.filePath = req.file.path;
    }
    if (invoice.status === 'rejected') invoice.status = 'pending';
    await invoice.save();
    
    const storedFileUrl = invoice.filePath ? ('/uploads/' + path.basename(invoice.filePath)) : null;
    await recordMovement(invoice.id, 'updated', prevStatus, 'pending', req, 'Invoice resubmitted after rejection', {
      selectedPeriod: invoice.selectedPeriod,
      serviceStartDate: invoice.periodStart,
      serviceEndDate: invoice.periodEnd,
      contractNo: invoice.contractNo,
      invoiceNo: invoice.invoiceNo,
      taxableValue: invoice.invoiceBaseAmount,
      gstRate: gstRate || null,
      gstAmount: invoice.taxAmount,
      totalInvoiceValue: invoice.amount,
      fileName: invoice.fileName,
      fileUrl: storedFileUrl
    });

    res.json({ message: 'Invoice updated', invoice });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Delete invoice (only if pending)
router.post('/invoices/:id/decision', financeEditor, async (req, res) => {
  try {
    const invoice = await Invoice.findByPk(req.params.id);
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
    if (invoice.status !== 'pending') {
      return res.status(400).json({ error: 'Only a submitted invoice can be accepted or rejected' });
    }
    if (req.body.decision === 'reject') {
      const fromStatus = invoice.status;
      invoice.status = 'rejected';
      invoice.rejectionRemarks = req.body.remarks || 'Returned to vendor';
      invoice.financeStatus = 'not_yet_paid';
      invoice.rejectedBy = req.user ? (req.user.name || req.user.email) : 'system';
      invoice.rejectedAt = new Date();
      invoice.acceptedBy = null;
      invoice.acceptedAt = null;
      await invoice.save();
      const rejFileUrl = invoice.filePath ? ('/uploads/' + path.basename(invoice.filePath)) : null;
      await recordMovement(invoice.id, 'rejected', fromStatus, 'rejected', req, req.body.remarks || 'Returned to vendor', {
        rejectionRemarks: invoice.rejectionRemarks,
        selectedPeriod: invoice.selectedPeriod,
        serviceStartDate: invoice.periodStart,
        serviceEndDate: invoice.periodEnd,
        contractNo: invoice.contractNo,
        invoiceNo: invoice.invoiceNo,
        taxableValue: invoice.invoiceBaseAmount,
        gstAmount: invoice.taxAmount,
        totalInvoiceValue: invoice.amount,
        fileName: invoice.fileName,
        fileUrl: rejFileUrl
      });
      res.json({ message: 'Invoice returned to vendor', invoice });
    } else if (req.body.decision === 'accept') {
      const fromStatus = invoice.status;
      invoice.status = 'approved';
      invoice.financeStatus = 'not_yet_paid';
      invoice.invoiceApprovedDate = req.body.invoiceApprovedDate || new Date().toISOString().slice(0, 10);
      invoice.acceptedBy = req.user ? (req.user.name || req.user.email) : 'system';
      invoice.acceptedAt = new Date();
      invoice.rejectedBy = null;
      invoice.rejectedAt = null;
      await invoice.save();
      await recordMovement(invoice.id, 'accepted', fromStatus, 'approved', req, 'Invoice accepted by acceptor', { invoiceApprovedDate: invoice.invoiceApprovedDate });
      res.json({ message: 'Invoice accepted. Finance notified.', invoice });
    } else {
      return res.status(400).json({ error: 'Decision must be accept or reject' });
    }
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/invoices/:id/finance', financeEditor, async (req, res) => {
  try {
    const invoice = await Invoice.findByPk(req.params.id);
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
    // Allow finance updates during acceptor review (pending) or after approval (approved/paid)
    if (!['pending', 'approved', 'paid'].includes(invoice.status)) {
      return res.status(400).json({ error: 'Finance can update only during review (pending) or after approval (approved/paid)' });
    }
    const fromStatus = invoice.status;
    const paid = req.body.financeStatus === 'paid';
    invoice.financeStatus = paid ? 'paid' : 'not_yet_paid';
    invoice.status = paid ? 'paid' : invoice.status;
    if (req.body.amount !== undefined && req.body.amount !== '' && req.body.amount !== null) {
      invoice.amount = req.body.amount;
    }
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
      invoice.gstPaid = req.body.gstPaid === '' || req.body.gstPaid == null ? invoice.gstPaid : req.body.gstPaid;
      invoice.itTdsDeducted = req.body.itTdsDeducted === '' || req.body.itTdsDeducted == null ? invoice.itTdsDeducted : req.body.itTdsDeducted;
      invoice.gstTdsDeducted = req.body.gstTdsDeducted === '' || req.body.gstTdsDeducted == null ? invoice.gstTdsDeducted : req.body.gstTdsDeducted;
    } else {
      // Update finance fields during review (not paid yet)
      invoice.contractAmount = req.body.contractAmount === '' || req.body.contractAmount == null ? null : req.body.contractAmount;
      invoice.taxableTotalAmount = req.body.taxableTotalAmount === '' || req.body.taxableTotalAmount == null ? null : req.body.taxableTotalAmount;
      invoice.deduction = req.body.deduction === '' || req.body.deduction == null ? null : req.body.deduction;
      invoice.deductionRemarks = req.body.deductionRemarks || null;
      invoice.retention = req.body.retention === '' || req.body.retention == null ? null : req.body.retention;
      invoice.retentionRemarks = req.body.retentionRemarks || null;
      invoice.paymentUtr = req.body.paymentUtr || null;
      invoice.paymentDate = req.body.paymentDate || null;
      invoice.invoiceApprovedDate = req.body.invoiceApprovedDate || invoice.invoiceApprovedDate;
      invoice.gstPaid = req.body.gstPaid === '' || req.body.gstPaid == null ? invoice.gstPaid : req.body.gstPaid;
      invoice.itTdsDeducted = req.body.itTdsDeducted === '' || req.body.itTdsDeducted == null ? invoice.itTdsDeducted : req.body.itTdsDeducted;
      invoice.gstTdsDeducted = req.body.gstTdsDeducted === '' || req.body.gstTdsDeducted == null ? invoice.gstTdsDeducted : req.body.gstTdsDeducted;
    }
    await invoice.save();
    const metadata = {
      gstPaid: invoice.gstPaid,
      itTdsDeducted: invoice.itTdsDeducted,
      gstTdsDeducted: invoice.gstTdsDeducted,
      deduction: invoice.deduction,
      retention: invoice.retention,
      paymentUtr: invoice.paymentUtr,
      contractAmount: invoice.contractAmount,
      taxableTotalAmount: invoice.taxableTotalAmount
    };
    await recordMovement(invoice.id, paid ? 'paid' : 'finance_updated', fromStatus, paid ? 'paid' : invoice.status, req, paid ? 'Invoice marked as paid' : 'Finance details updated', metadata);

    if (paid) {
      try {
        const mappings = await VendorContract.findAll({ where: { vendorId: invoice.vendorId } });
        for (const m of mappings) {
          await checkAndSetContractComplete(m.contractId);
        }
      } catch (_) {}
    }

    res.json({ message: paid ? 'Invoice marked paid' : 'Finance details updated', invoice });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Settle retention for an invoice
router.post('/invoices/:id/settle-retention', financeEditor, async (req, res) => {
  try {
    const invoice = await Invoice.findByPk(req.params.id);
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
    if (!(Number(invoice.retention || 0) > 0)) {
      return res.status(400).json({ error: 'No retention amount is recorded on this invoice' });
    }
    const { retentionSettledAmount, retentionSettledDate, retentionSettledUtr, retentionSettledRemarks } = req.body;
    invoice.retentionSettled = true;
    invoice.retentionSettledAmount = retentionSettledAmount === '' || retentionSettledAmount == null ? invoice.retention : retentionSettledAmount;
    invoice.retentionSettledDate = retentionSettledDate || new Date().toISOString().split('T')[0];
    invoice.retentionSettledUtr = retentionSettledUtr || null;
    invoice.retentionSettledRemarks = retentionSettledRemarks || null;
    await invoice.save();

    await recordMovement(
      invoice.id,
      'finance_updated',
      invoice.status,
      invoice.status,
      req,
      'Retention settled: ' + (invoice.retentionSettledRemarks || 'Settled'),
      {
        retentionSettledAmount: invoice.retentionSettledAmount,
        retentionSettledDate: invoice.retentionSettledDate,
        retentionSettledUtr: invoice.retentionSettledUtr
      }
    );

    res.json({ message: 'Retention settled successfully', invoice });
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
    else if (!['admin', 'reviewer', 'approver', 'hod', 'checker', 'acceptor'].includes(req.user.role)) return res.status(403).json({ error: 'Access denied' });
    const invoice = await Invoice.findOne({ where });
    if (!invoice || !invoice.filePath) return res.status(404).json({ error: 'File not found' });
    const absPath = path.resolve(invoice.filePath);
    res.setHeader('Content-Type', mime.lookup(invoice.fileName || invoice.filePath || 'invoice-file') || 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="' + String(invoice.fileName || 'invoice-file').replace(/"/g, '') + '"');
    res.sendFile(absPath);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Get invoice movement history (audit trail)
router.get('/invoices/:id/movements', async (req, res) => {
  try {
    const where = { id: req.params.id };
    if (req.user.role === 'vendor') where.vendorId = req.user.id;
    else if (!['admin', 'reviewer', 'approver', 'hod', 'acceptor', 'checker'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const invoice = await Invoice.findOne({ where });
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });

    const movements = await InvoiceMovement.findAll({
      where: { invoiceId: invoice.id },
      order: [['createdAt', 'ASC']]
    });
    res.json(movements);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;