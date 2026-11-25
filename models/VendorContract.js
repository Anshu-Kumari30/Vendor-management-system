const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const VendorContract = sequelize.define('VendorContract', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  vendorId: { type: DataTypes.INTEGER, allowNull: false },
  contractId: { type: DataTypes.INTEGER, allowNull: false },
  assignedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  updatedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, { tableName: 'vendor_contracts', timestamps: true });

module.exports = VendorContract;
