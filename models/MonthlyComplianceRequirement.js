const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const MonthlyComplianceRequirement = sequelize.define('MonthlyComplianceRequirement', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  contractId: { type: DataTypes.INTEGER, allowNull: false },
  year: { type: DataTypes.INTEGER, allowNull: false },
  month: { type: DataTypes.INTEGER, allowNull: false }, // 1 to 12
  type: { type: DataTypes.STRING, defaultValue: 'technical' }, // 'technical' or 'hrir'
  requiredItemKeys: { type: DataTypes.TEXT, allowNull: false }, // JSON array of selected S.Nos e.g. "[1,2,3,9]"
  submissionsJson: { type: DataTypes.TEXT, allowNull: true }, // JSON of vendor uploads: { "1": { "filename": "...", "originalFilename": "...", "uploadedAt": "..." } }
  savedBy: { type: DataTypes.STRING, defaultValue: 'admin' },
  createdAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  updatedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, { tableName: 'monthly_compliance_requirements', timestamps: true });

module.exports = MonthlyComplianceRequirement;
