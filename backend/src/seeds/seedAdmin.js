/**
 * Creates a demo admin user WITH a tenant (organization).
 *
 * This is for development/testing. For production deployments, use:
 *   - seedSuperAdmin.js to create the GrowInch platform owner, then
 *   - Create organizations via the /admin/organizations page, or
 *   - Let users self-register via /register
 *
 * Usage (from backend/):
 *   node src/seeds/seedAdmin.js
 */
const mongoose = require('../db');
const dotenv = require('dotenv');
const path = require('path');

// Load env vars
dotenv.config({ path: path.join(__dirname, '../../.env') });

const User = require('../models/User');
const Tenant = require('../models/Tenant');
const Warehouse = require('../models/Warehouse');

const EMAIL = 'admin@growinch.com';
const PASSWORD = 'Admin@123';
const ORG_NAME = 'Demo Organization';

const seedAdmin = async () => {
  try {
    // Connect to MongoDB
    await mongoose.connect(process.env.DATABASE_URL);
    console.log('Connected to MongoDB');

    // Check if admin already exists
    let existingAdmin = await User.findOne({ email: EMAIL });

    if (existingAdmin) {
      // If admin exists but has no tenant, create one and link it
      if (!existingAdmin.tenant) {
        console.log('Admin user exists but has no tenant. Creating tenant...');

        let tenant = await Tenant.findOne({ email: EMAIL });
        if (!tenant) {
          tenant = await Tenant.create({
            name: ORG_NAME,
            email: EMAIL,
            phone: '+91-9876543210',
            address: { city: 'Chennai', state: 'Tamil Nadu', country: 'India' },
            subscription: { plan: process.env.DEFAULT_PLAN || 'enterprise', status: 'active' },
          });

          // Create default warehouse
          await Warehouse.create({
            tenant: tenant._id,
            code: 'MAIN',
            name: 'Main Warehouse',
            type: 'main',
            isDefault: true,
            address: { city: 'Chennai', state: 'Tamil Nadu' },
          }).catch(() => {});
        }

        existingAdmin.tenant = tenant._id;
        existingAdmin.isOwner = true;
        await existingAdmin.save();

        tenant.owner = existingAdmin._id;
        await tenant.save();

        console.log('✅ Tenant created and linked to existing admin!');
        console.log('-----------------------------------');
        console.log(`Organization: ${ORG_NAME}`);
        console.log(`Email: ${EMAIL}`);
        console.log(`Password: ${PASSWORD}`);
        console.log('-----------------------------------');
        process.exit(0);
      }

      console.log('Admin user already exists with tenant!');
      console.log(`Email: ${EMAIL}`);
      console.log(`Password: ${PASSWORD}`);
      process.exit(0);
    }

    // Create tenant (organization) first
    const tenant = await Tenant.create({
      name: ORG_NAME,
      email: EMAIL,
      phone: '+91-9876543210',
      address: { city: 'Chennai', state: 'Tamil Nadu', country: 'India' },
      subscription: { plan: process.env.DEFAULT_PLAN || 'enterprise', status: 'active' },
    });

    // Create admin user linked to tenant
    const adminUser = await User.create({
      name: 'Admin',
      email: EMAIL,
      password: PASSWORD,
      role: 'admin',
      isActive: true,
      isOwner: true,
      tenant: tenant._id,
    });

    // Link tenant back to admin
    tenant.owner = adminUser._id;
    await tenant.save();

    // Create default warehouse for the organization
    await Warehouse.create({
      tenant: tenant._id,
      code: 'MAIN',
      name: 'Main Warehouse',
      type: 'main',
      isDefault: true,
      address: { city: 'Chennai', state: 'Tamil Nadu' },
    }).catch(() => {});

    console.log('✅ Admin user and organization created successfully!');
    console.log('-----------------------------------');
    console.log(`Organization: ${ORG_NAME}`);
    console.log(`Email: ${EMAIL}`);
    console.log(`Password: ${PASSWORD}`);
    console.log('Role: admin');
    console.log('-----------------------------------');
    console.log('⚠️  Please change the password after first login!');

    process.exit(0);
  } catch (error) {
    console.error('Error seeding admin:', error.message);
    process.exit(1);
  }
};

seedAdmin();
