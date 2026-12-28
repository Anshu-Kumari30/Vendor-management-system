const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const VendorProject = sequelize.define('VendorProject', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  vendorId: { type: DataTypes.INTEGER, allowNull: false },
  projectId: { type: DataTypes.INTEGER, allowNull: false },
  assignedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  updatedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, { tableName: 'vendor_projects', timestamps: true });

module.exports = VendorProject;
