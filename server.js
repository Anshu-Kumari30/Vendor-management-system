require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const path = require('path');
const mysql = require('mysql2/promise');
const logger = require('./config/logger');
const sequelize = require('./config/database');
require('./models/User');
require('./models/Project');
require('./models/Contract');
require('./models/Document');
require('./models/TechnicalCompliance');
require('./models/MonthlyComplianceRequirement');
require('./models/CheckerTabs');
require('./models/VendorTabs');
require('./models/Department');
require('./models/VendorContract');
require('./models/VendorProject');
require('./models/ComplianceSubmission');
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const vendorInvoiceLedgerRoutes = require('./routes/vendorInvoiceLedger');

const app = express();
const PORT = process.env.PORT || 3001;

// Security middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      connectSrc: ["'self'", "http://localhost:3001", "http://localhost:3001"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      scriptSrcAttr: ["'unsafe-inline'"],
      formAction: ["'self'", "javascript:"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      imgSrc: ["'self'", "data:", "blob:"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"]
    }
  }
}));
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  message: { error: 'Too many requests, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path === '/api/health'
});
app.use('/api/', limiter);

// Static files
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/vendor/invoice-ledger', vendorInvoiceLedgerRoutes);

// Role-based dashboard endpoints
app.get('/api/dashboard', require('./middleware/auth').verify_token, (req, res) => {
  const role = req.user.role;
  const tabs = {
    vendor: ['Invoice Ledger'],
    reviewer: ['Projects', 'Contracts', 'Technical Review', 'HR / IR Clearance', 'Invoice Ledger', 'PBG & Insurance'],
    approver: ['Projects', 'Contracts', 'Technical Review', 'HR / IR Clearance', 'Invoice Ledger', 'PBG & Insurance'],
    hod: ['Projects', 'Contracts', 'Technical Review', 'HR / IR Clearance', 'Invoice Ledger', 'PBG & Insurance'],
    acceptor: ['Projects', 'Contracts', 'Technical Review', 'HR / IR Clearance', 'Invoice Ledger', 'PBG & Insurance'],
    checker: ['Projects', 'Contracts', 'Technical Review', 'HR / IR Clearance', 'Invoice Ledger', 'PBG & Insurance'],
    admin: ['Projects', 'Contracts', 'Technical Review', 'HR / IR Clearance', 'Invoice Ledger', 'PBG & Insurance']
  };
  res.json({ role, tabs: tabs[role] || [], user: { name: req.user.name, email: req.user.email } });
});

// Health
app.get('/api/health', (req, res) => res.json({ status: 'ok', theme: 'warm-editorial' }));

// Standalone auth pages (served directly)
app.get('/login', (req, res) => res.sendFile(path.join(__dirname, 'public', 'login.html')));
app.get('/signup', (req, res) => res.sendFile(path.join(__dirname, 'public', 'signup.html')));
app.get('/forgot-password', (req, res) => res.sendFile(path.join(__dirname, 'public', 'forgot-password.html')));
app.get('/reset-password', (req, res) => res.sendFile(path.join(__dirname, 'public', 'reset-password.html')));
app.get('/invoice-review', (req, res) => res.sendFile(path.join(__dirname, 'public', 'invoice-review.html')));

// Landing page redirects to dashboard (auth required -> login if not logged in)
app.get('/', (req, res) => res.redirect('/dashboard'));

// Dashboard and module pages (server-rendered HTML)
app.get('/dashboard', (req, res) => res.sendFile(path.join(__dirname, 'public', 'dashboard.html')));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('/add-project', (req, res) => res.sendFile(path.join(__dirname, 'public', 'add-project.html')));
app.get('/add-contract', (req, res) => res.sendFile(path.join(__dirname, 'public', 'add-contract.html')));
app.get('/add-document', (req, res) => res.sendFile(path.join(__dirname, 'public', 'add-document.html')));
app.get('/technical-compliance', (req, res) => res.sendFile(path.join(__dirname, 'public', 'technical-compliance.html')));
app.get('/hr-ir-clearance', (req, res) => res.sendFile(path.join(__dirname, 'public', 'hr-ir-clearance.html')));
app.get('/acceptor-compliance', (req, res) => res.sendFile(path.join(__dirname, 'public', 'acceptor-compliance.html')));
app.get('/vendor/invoice-ledger', (req, res) => res.sendFile(path.join(__dirname, 'public', 'vendor-invoice-ledger.html')));
app.get('/add-invoice', (req, res) => res.sendFile(path.join(__dirname, 'public', 'add-invoice.html')));

async function ensureColumn(table, column, definition) {
  try {
    const [rows] = await sequelize.query(
      'SELECT COUNT(*) AS c FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
      { replacements: [table, column] }
    );
    if (rows && rows.length > 0 && Number(rows[0].c) === 0) {
      await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN ${definition}`);
    }
  } catch (err) {
    console.warn(`Note: Column check for ${table}.${column} skipped or restricted:`, err.message);
  }
}

async function ensureSchema() {
  try {
    await ensureColumn('users', 'accessLevel', "accessLevel ENUM('view','edit','head') NOT NULL DEFAULT 'edit'");
    await sequelize.query("UPDATE users SET accessLevel = 'head' WHERE role = 'admin'");
  } catch (_) {}

  try {
    await ensureColumn('invoices', 'rejectedBy', 'rejectedBy VARCHAR(255) NULL');
    await ensureColumn('invoices', 'rejectedAt', 'rejectedAt DATETIME NULL');
  } catch (_) {}

  // invoice_movements table
  try {
    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS invoice_movements (
        id INT AUTO_INCREMENT PRIMARY KEY,
        invoiceId INT NOT NULL,
        action ENUM('submitted','updated','accepted','rejected','finance_updated','paid','file_downloaded') NOT NULL,
        fromStatus VARCHAR(50),
        toStatus VARCHAR(50),
        performedBy VARCHAR(255),
        performedByRole VARCHAR(50),
        remarks TEXT,
        metadata JSON,
        createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_invoice_movements_invoiceId (invoiceId)
      )
    `);
  } catch (_) {}

  try {
    await ensureColumn('user_departments', 'accessLevel', "accessLevel ENUM('no access','view','edit','head') NOT NULL DEFAULT 'no access'");
  } catch (_) {}

  const invoiceColumns = [
    ['selectedPeriod', 'selectedPeriod VARCHAR(255) NULL'],
    ['invoiceDate', 'invoiceDate DATE NULL'],
    ['invoicePeriod', 'invoicePeriod VARCHAR(255) NULL'],
    ['invoiceBaseAmount', 'invoiceBaseAmount DECIMAL(15,2) NULL'],
    ['taxAmount', 'taxAmount DECIMAL(15,2) NULL'],
    ['gstPaid', 'gstPaid DECIMAL(15,2) NULL'],
    ['itTdsDeducted', 'itTdsDeducted DECIMAL(15,2) NULL'],
    ['gstTdsDeducted', 'gstTdsDeducted DECIMAL(15,2) NULL'],
    ['retentionSettled', 'retentionSettled TINYINT(1) NULL DEFAULT 0'],
    ['retentionSettledAmount', 'retentionSettledAmount DECIMAL(15,2) NULL'],
    ['retentionSettledDate', 'retentionSettledDate DATE NULL'],
    ['retentionSettledUtr', 'retentionSettledUtr VARCHAR(255) NULL'],
    ['retentionSettledRemarks', 'retentionSettledRemarks TEXT NULL'],
    ['periodStart', 'periodStart DATE NULL'],
    ['periodEnd', 'periodEnd DATE NULL'],
    ['fileName', 'fileName VARCHAR(255) NULL'],
    ['filePath', 'filePath VARCHAR(255) NULL'],
    ['financeStatus', "financeStatus VARCHAR(32) NULL DEFAULT 'not_yet_paid'"],
    ['referenceNumber', 'referenceNumber VARCHAR(255) NULL'],
    ['contractNo', 'contractNo VARCHAR(255) NULL'],
    ['paymentDate', 'paymentDate DATE NULL'],
    ['amountPaid', 'amountPaid DECIMAL(15,2) NULL'],
    ['deduction', 'deduction DECIMAL(15,2) NULL'],
    ['deductionRemarks', 'deductionRemarks TEXT NULL'],
    ['retention', 'retention DECIMAL(15,2) NULL'],
    ['retentionRemarks', 'retentionRemarks TEXT NULL'],
    ['contractAmount', 'contractAmount DECIMAL(15,2) NULL'],
    ['taxableTotalAmount', 'taxableTotalAmount DECIMAL(15,2) NULL'],
    ['paymentUtr', 'paymentUtr VARCHAR(255) NULL'],
    ['invoiceApprovedDate', 'invoiceApprovedDate DATE NULL'],
    ['rejectionRemarks', 'rejectionRemarks TEXT NULL'],
    ['acceptedBy', 'acceptedBy VARCHAR(255) NULL'],
    ['acceptedAt', 'acceptedAt DATETIME NULL'],
    ['rejectedBy', 'rejectedBy VARCHAR(255) NULL'],
    ['rejectedAt', 'rejectedAt DATETIME NULL']
  ];
  for (const [name, definition] of invoiceColumns) {
    try { await ensureColumn('invoices', name, definition); } catch (_) {}
  }

  const contractColumns = [
    ['bgStartDate', 'bgStartDate DATE NULL'],
    ['bgEndDate', 'bgEndDate DATE NULL'],
    ['scopeExcelFile', 'scopeExcelFile VARCHAR(255) NULL'],
    ['scopeExcelOriginalName', 'scopeExcelOriginalName VARCHAR(255) NULL'],
    ['scopeDeliverablesJson', 'scopeDeliverablesJson LONGTEXT NULL'],
    ['hrExcelFile', 'hrExcelFile VARCHAR(255) NULL'],
    ['hrExcelOriginalName', 'hrExcelOriginalName VARCHAR(255) NULL'],
    ['hrDeliverablesJson', 'hrDeliverablesJson LONGTEXT NULL'],
    ['yearWiseRemarks', 'yearWiseRemarks LONGTEXT NULL'],
    ['status', "status VARCHAR(32) NOT NULL DEFAULT 'Active'"]
  ];
  for (const [name, definition] of contractColumns) {
    try { await ensureColumn('contracts', name, definition); } catch (_) {}
  }

  try {
    const MonthlyComplianceRequirement = require('./models/MonthlyComplianceRequirement');
    await MonthlyComplianceRequirement.sync();
    await ensureColumn('monthly_compliance_requirements', 'type', "type VARCHAR(32) NOT NULL DEFAULT 'technical'");
  } catch (_) {}

  try {
    const ComplianceSubmission = require('./models/ComplianceSubmission');
    await ComplianceSubmission.sync();
    await ensureColumn('compliance_submissions', 'revisionHistory', 'revisionHistory LONGTEXT NULL');
  } catch (_) {}
}

async function ensureDatabaseExists(host, port, user, password, dbName) {
  logger.info(`Ensuring database: ${dbName}`);
  const conn = await mysql.createConnection({ host, port: Number(port), user, password });
  try {
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName.replace(/`/g, '')}\``);
    logger.info(`Database '${dbName}' ensured.`);
  } finally {
    await conn.end();
  }
}

async function waitForMySQL(maxRetries = 5, delayMs = 1500) {
  const start = Date.now();
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      await sequelize.authenticate();
      const elapsed = ((Date.now() - start) / 1000).toFixed(1);
      logger.info('MySQL is ready');
      logger.info(`Waiting for MySQL completed in ${elapsed}s`);
      return true;
    } catch (err) {
      if (attempt === maxRetries) throw err;
      logger.warn(`MySQL not ready (attempt ${attempt}/${maxRetries}): ${err.message}`);
      await new Promise(r => setTimeout(r, delayMs));
    }
  }
}

async function bootstrap() {
  const dbHost = process.env.DB_HOST || '127.0.0.1';
  const dbPort = process.env.DB_PORT || 3306;
  const dbUser = process.env.DB_USER || 'root';
  const dbPass = process.env.DB_PASS || 'root0930@';
  const dbName = process.env.DB_NAME || 'vendor_mgmt_db';
  const envName = process.env.NODE_ENV || 'development';

  logger.info(`Starting with DB_HOST=${dbHost} DB_PORT=${dbPort} DB_USER=${dbUser}`);

  try {
    await ensureDatabaseExists(dbHost, dbPort, dbUser, dbPass, dbName);
    await waitForMySQL();

    const tableStart = Date.now();
    try {
      await sequelize.sync({ force: false });
    } catch (syncErr) {
      if (syncErr && (syncErr.parent?.code === 'ER_TOO_MANY_KEYS' || String(syncErr.message).includes('ER_TOO_MANY_KEYS'))) {
        logger.warn('Skipping schema alter due to ER_TOO_MANY_KEYS (too many indexes). Continuing startup.');
      } else {
        throw syncErr;
      }
    }
    await ensureSchema();
    const tableElapsed = ((Date.now() - tableStart) / 1000).toFixed(1);
    logger.info(`Creating tables completed in ${tableElapsed}s`);
  } catch (err) {
    logger.warn(`Database connection unavailable, starting HTTP server in resilient mode: ${err.message}`);
  }

  logger.info(`ENVIRONMENT - ${envName}`);
  const expressStart = Date.now();
  app.listen(PORT, () => {
    const expressElapsed = ((Date.now() - expressStart) / 1000).toFixed(1);
    logger.info(`Express server running at port ${PORT}`);
    logger.info(`Starting Express completed in ${expressElapsed}s`);
  });
}

bootstrap();