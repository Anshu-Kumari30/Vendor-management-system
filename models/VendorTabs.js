const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const VendorDetail = sequelize.define('VendorDetail', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  vendorId: { type: DataTypes.INTEGER },
  companyName: { type: DataTypes.STRING },
  address: { type: DataTypes.TEXT },
  contactPerson: { type: DataTypes.STRING },
  phone: { type: DataTypes.STRING },
  email: { type: DataTypes.STRING },
  gstNo: { type: DataTypes.STRING },
  panNo: { type: DataTypes.STRING },
  bankDetails: { type: DataTypes.TEXT },
  createdAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  updatedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, { tableName: 'vendor_details', timestamps: true });

const TechnicalCompliance = sequelize.define('TechnicalCompliance', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  vendorId: { type: DataTypes.INTEGER },
  isoCertified: { type: DataTypes.BOOLEAN, defaultValue: false },
  qualityRating: { type: DataTypes.STRING },
  auditStatus: { type: DataTypes.STRING },
  remarks: { type: DataTypes.TEXT },
  createdAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  updatedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, { tableName: 'technical_compliance', timestamps: true });

const HRIR = sequelize.define('HRIR', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  vendorId: { type: DataTypes.INTEGER },
  employeeCount: { type: DataTypes.INTEGER },
  laborCompliance: { type: DataTypes.BOOLEAN, defaultValue: false },
  insuranceStatus: { type: DataTypes.STRING },
  remarks: { type: DataTypes.TEXT },
  createdAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  updatedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, { tableName: 'hr_ir', timestamps: true });

const Invoice = sequelize.define('Invoice', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  vendorId: { type: DataTypes.INTEGER },
  contractNo: { type: DataTypes.STRING },
  invoiceNo: { type: DataTypes.STRING },
  amount: { type: DataTypes.DECIMAL(15, 2) },
  status: { type: DataTypes.ENUM('pending', 'approved', 'rejected', 'paid'), defaultValue: 'pending' },
  date: { type: DataTypes.DATEONLY },
  remarks: { type: DataTypes.TEXT },
  
  // Invoice Details Form Fields
  selectedPeriod: { type: DataTypes.STRING },
  invoiceDate: { type: DataTypes.DATEONLY },
  invoicePeriod: { type: DataTypes.STRING },
  invoiceBaseAmount: { type: DataTypes.DECIMAL(15, 2) },
  taxAmount: { type: DataTypes.DECIMAL(15, 2) },
  gstPaid: { type: DataTypes.DECIMAL(15, 2) },
  itTdsDeducted: { type: DataTypes.DECIMAL(15, 2) },
  gstTdsDeducted: { type: DataTypes.DECIMAL(15, 2) },
  retentionSettled: { type: DataTypes.BOOLEAN, defaultValue: false },
  retentionSettledAmount: { type: DataTypes.DECIMAL(15, 2) },
  retentionSettledDate: { type: DataTypes.DATEONLY },
  retentionSettledUtr: { type: DataTypes.STRING },
  retentionSettledRemarks: { type: DataTypes.TEXT },
  periodStart: { type: DataTypes.DATEONLY },
  periodEnd: { type: DataTypes.DATEONLY },
  fileName: { type: DataTypes.STRING },
  filePath: { type: DataTypes.STRING },
  financeStatus: { type: DataTypes.STRING, defaultValue: 'not_yet_paid' },
  referenceNumber: { type: DataTypes.STRING },
  paymentDate: { type: DataTypes.DATEONLY },
  amountPaid: { type: DataTypes.DECIMAL(15, 2) },
  deduction: { type: DataTypes.DECIMAL(15, 2) },
  deductionRemarks: { type: DataTypes.TEXT },
  retention: { type: DataTypes.DECIMAL(15, 2) },
  retentionRemarks: { type: DataTypes.TEXT },
  contractAmount: { type: DataTypes.DECIMAL(15, 2) },
  taxableTotalAmount: { type: DataTypes.DECIMAL(15, 2) },
  paymentUtr: { type: DataTypes.STRING },
  invoiceApprovedDate: { type: DataTypes.DATEONLY },
  rejectionRemarks: { type: DataTypes.TEXT },
  acceptedBy: { type: DataTypes.STRING },
  acceptedAt: { type: DataTypes.DATE },
  rejectedBy: { type: DataTypes.STRING },
  rejectedAt: { type: DataTypes.DATE },

  createdAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  updatedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, { tableName: 'invoices', timestamps: true });

// Invoice Movement / Audit Trail
const InvoiceMovement = sequelize.define('InvoiceMovement', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  invoiceId: { type: DataTypes.INTEGER, allowNull: false },
  action: { type: DataTypes.ENUM('submitted', 'updated', 'accepted', 'rejected', 'finance_updated', 'paid', 'file_downloaded'), allowNull: false },
  fromStatus: { type: DataTypes.STRING },
  toStatus: { type: DataTypes.STRING },
  performedBy: { type: DataTypes.STRING },
  performedByRole: { type: DataTypes.STRING },
  remarks: { type: DataTypes.TEXT },
  metadata: { type: DataTypes.JSON },
  createdAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, { tableName: 'invoice_movements', timestamps: true });

const PaymentTerm = sequelize.define('PaymentTerm', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  vendorId: { type: DataTypes.INTEGER },
  paymentFrequency: { type: DataTypes.STRING }, // Monthly, Quarterly, Half-Yearly, Yearly
  gstRate: { type: DataTypes.DECIMAL(5, 2) }, // GST Rate percentage
  currentQuarterlyReference: { type: DataTypes.STRING }, // Current quarterly reference
  createdAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  updatedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, { tableName: 'payment_terms', timestamps: true });

// Invoice Windows Model
const InvoiceWindow = sequelize.define('InvoiceWindow', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  vendorId: { type: DataTypes.INTEGER },
  period: { type: DataTypes.STRING }, // e.g., "Q1 2025", "Jan 2025"
  technical: { type: DataTypes.STRING }, // Technical status/remarks
  hrIr: { type: DataTypes.STRING }, // HR/IR status/remarks
  status: { type: DataTypes.ENUM('open', 'closed', 'pending'), defaultValue: 'open' },
  startDate: { type: DataTypes.DATEONLY },
  endDate: { type: DataTypes.DATEONLY },
  createdAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  updatedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, { tableName: 'invoice_windows', timestamps: true });

const MeetingMinute = sequelize.define('MeetingMinute', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  vendorId: { type: DataTypes.INTEGER },
  meetingDate: { type: DataTypes.DATEONLY },
  agenda: { type: DataTypes.TEXT },
  minutes: { type: DataTypes.TEXT },
  actionItems: { type: DataTypes.TEXT },
  actionTrackerStatus: { type: DataTypes.STRING },
  createdAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  updatedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, { tableName: 'meeting_minutes', timestamps: true });

module.exports = { VendorDetail, TechnicalCompliance, HRIR, Invoice, InvoiceMovement, MeetingMinute, PaymentTerm, InvoiceWindow };
