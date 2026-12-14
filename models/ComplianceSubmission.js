const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const ComplianceSubmission = sequelize.define('ComplianceSubmission', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  uuid: { type: DataTypes.CHAR(36), defaultValue: DataTypes.UUIDV4, unique: true },
  contractId: { type: DataTypes.INTEGER, allowNull: false },
  year: { type: DataTypes.INTEGER, allowNull: false },
  month: { type: DataTypes.INTEGER, allowNull: false },
  sno: { type: DataTypes.STRING(50), allowNull: false },
  type: { type: DataTypes.STRING(50), allowNull: false, defaultValue: 'technical' },

  filename: { type: DataTypes.STRING(255), allowNull: true },
  originalFilename: { type: DataTypes.STRING(255), allowNull: true },
  filePath: { type: DataTypes.TEXT, allowNull: true },
  fileUrl: { type: DataTypes.STRING(500), allowNull: true },

  status: {
    type: DataTypes.ENUM('pending', 'accepted', 'rejected'),
    allowNull: false,
    defaultValue: 'pending'
  },

  submissionCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },

  remarks: { type: DataTypes.TEXT, allowNull: true },
  reviewedBy: { type: DataTypes.STRING(255), allowNull: true },
  reviewedAt: { type: DataTypes.DATE, allowNull: true },

  submittedBy: { type: DataTypes.STRING(255), allowNull: true },
  submittedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW },

  acceptedBy: { type: DataTypes.STRING(255), allowNull: true },
  acceptedAt: { type: DataTypes.DATE, allowNull: true },
  rejectedBy: { type: DataTypes.STRING(255), allowNull: true },
  rejectedAt: { type: DataTypes.DATE, allowNull: true },
  revisionHistory: { type: DataTypes.TEXT('long'), allowNull: true }
}, {
  tableName: 'compliance_submissions',
  timestamps: true,
  indexes: [
    { fields: ['contractId', 'year', 'month', 'sno', 'type'] },
    { fields: ['status'] },
    { fields: ['submittedBy'] },
    { fields: ['reviewedBy'] }
  ]
});

module.exports = ComplianceSubmission;
