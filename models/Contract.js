const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Contract = sequelize.define('Contract', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  uuid: { type: DataTypes.CHAR(36), defaultValue: DataTypes.UUIDV4, unique: true },
  projectId: { type: DataTypes.INTEGER, allowNull: true },
  contractName: { type: DataTypes.STRING, allowNull: false },
  contractNo: { type: DataTypes.STRING, allowNull: true },
  poNo: { type: DataTypes.STRING, allowNull: true },
  contractType: { type: DataTypes.STRING },
  siteInCharge: { type: DataTypes.STRING },
  bgValue: { type: DataTypes.DECIMAL(15, 2) },
  validity: { type: DataTypes.STRING },
  performanceMetric: { type: DataTypes.STRING },
  bgStartDate: { type: DataTypes.DATEONLY },
  bgEndDate: { type: DataTypes.DATEONLY },
  effectiveDate: { type: DataTypes.DATEONLY },
  endDate: { type: DataTypes.DATEONLY },
  scopeExcelFile: { type: DataTypes.STRING },
  scopeExcelOriginalName: { type: DataTypes.STRING },
  scopeDeliverablesJson: { type: DataTypes.TEXT('long') },
  hrExcelFile: { type: DataTypes.STRING },
  hrExcelOriginalName: { type: DataTypes.STRING },
  hrDeliverablesJson: { type: DataTypes.TEXT('long') },
  contractValueYearWise: { type: DataTypes.TEXT },
  yearWiseRemarks: { type: DataTypes.TEXT('long') },
  invoicingFrequency: { type: DataTypes.STRING },
  scopeSummary: { type: DataTypes.TEXT },
  status: { type: DataTypes.ENUM('Active', 'Complete'), allowNull: false, defaultValue: 'Active' },
  createdAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  updatedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, { tableName: 'contracts', timestamps: true });

module.exports = Contract;
