const User = require('../models/User');
const { logActivity } = require('../services/activityService');
const Tenant = require('../models/Tenant');
const licenseService = require('../services/licenseService');

// Email validation regex
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LENGTH = 254;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

// Input sanitization to prevent NoSQL injection
const sanitizeInput = (input) => {
  if (typeof input !== 'string') return '';
  return input.trim();
};

// Validate email format
const isValidEmail = (email) => {
  if (!email || typeof email !== 'string') return false;
  const sanitized = sanitizeInput(email).toLowerCase();
  return sanitized.length <= MAX_EMAIL_LENGTH && EMAIL_REGEX.test(sanitized);
};

// Validate password length
const isValidPassword = (password) => {
  if (!password || typeof password !== 'string') return false;
  return password.length >= MIN_PASSWORD_LENGTH && password.length <= MAX_PASSWORD_LENGTH;
};

// @desc    Register new organization (tenant) with admin user
// @route   POST /api/auth/register
exports.register = async (req, res, next) => {
  try {
    const { name, email, password, companyName, phone } = req.body;

    // Validate required fields
    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide name, email and password',
      });
    }

    // Validate email format
    if (!isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address',
      });
    }

    // Validate password length
    if (!isValidPassword(password)) {
      return res.status(400).json({
        success: false,
        message: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters`,
      });
    }

    // Sanitize inputs
    const sanitizedEmail = sanitizeInput(email).toLowerCase();
    const sanitizedName = sanitizeInput(name);

    // Check if user exists with this email (in any tenant)
    const existingUser = await User.findOne({ email: sanitizedEmail, isOwner: true });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'An account with this email already exists',
      });
    }

    // Create tenant first
    const tenant = await Tenant.create({
      name: companyName ? sanitizeInput(companyName) : `${sanitizedName}'s Organization`,
      email: sanitizedEmail,
      phone: phone ? sanitizeInput(phone) : undefined,
      owner: null, // Will update after creating user
    });

    // Create admin user for this tenant
    const user = await User.create({
      name: sanitizedName,
      email: sanitizedEmail,
      password,
      role: 'admin',
      tenant: tenant._id,
      isOwner: true,
    });

    // Update tenant with owner reference
    tenant.owner = user._id;
    await tenant.save();

    // Update tenant usage
    await tenant.incrementUsage('user');

    sendTokenResponse(user, 201, res, tenant);
  } catch (error) {
    next(error);
  }
};

// @desc    Register user within existing tenant (invite flow)
// @route   POST /api/auth/register-user
exports.registerUser = async (req, res, next) => {
  try {
    const { name, email, password, inviteToken } = req.body;

    // Find user by invite token
    const invitedUser = await User.findOne({
      inviteToken,
      inviteTokenExpire: { $gt: Date.now() },
    });

    if (!invitedUser) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired invite token',
      });
    }

    // Update user with password and clear invite token
    invitedUser.name = name;
    invitedUser.password = password;
    invitedUser.inviteToken = undefined;
    invitedUser.inviteTokenExpire = undefined;
    invitedUser.isActive = true;
    await invitedUser.save();

    sendTokenResponse(invitedUser, 200, res);
  } catch (error) {
    next(error);
  }
};

// @desc    Login user
// @route   POST /api/auth/login
exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    // Validate email & password presence
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email and password',
      });
    }

    // Validate email format
    if (!isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address',
      });
    }

    // Validate password length
    if (!isValidPassword(password)) {
      return res.status(400).json({
        success: false,
        message: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters`,
      });
    }

    // Sanitize email for database query
    const sanitizedEmail = sanitizeInput(email).toLowerCase();

    // Check for user (get owner accounts first, or any active account)
    const user = await User.findOne({
      email: sanitizedEmail,
      isActive: true,
    }).select('+password').sort({ isOwner: -1 });

    if (!user) {
      // known but switched-off login -> record the attempt for its organization
      const known = await User.findOne({ email: String(email).toLowerCase().trim() }).select('tenant name role email');
      if (known) await logActivity(req, { user: known, action: 'login_failed', reason: 'Login is switched off' });
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials',
      });
    }

    // Check if password matches
    const isMatch = await user.matchPassword(password);

    if (!isMatch) {
      await logActivity(req, { user, action: 'login_failed', reason: 'Wrong password' });
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials',
      });
    }

    // Check if user is active
    if (!user.isActive) {
      return res.status(401).json({
        success: false,
        message: 'Account is deactivated. Contact administrator.',
      });
    }

    // Get tenant info
    let tenant = null;
    if (user.tenant) {
      tenant = await Tenant.findById(user.tenant);
      if (tenant && !tenant.isActive) {
        await logActivity(req, { user, action: 'login_failed', reason: 'Organization is switched off' });
        return res.status(401).json({
          success: false,
          message: 'Your organization account has been deactivated.',
        });
      }
    }

    // Update last login
    user.lastLogin = new Date();
    await user.save();
    await logActivity(req, { user, action: 'login' });

    // Get license status for the response (skip for super_admin)
    let licenseStatus = null;
    if (user.role !== 'super_admin' && tenant) {
      try {
        const ls = await licenseService.getOrgStatus(tenant._id);
        licenseStatus = {
          required: ls.required,
          active: ls.active,
        };
      } catch {
        // If license check fails, assume license is required
        licenseStatus = { required: true, active: false };
      }
    }

    sendTokenResponse(user, 200, res, tenant, licenseStatus);
  } catch (error) {
    next(error);
  }
};

// @desc    Sign out (recorded in the usage log; the app then forgets its token)
// @route   POST /api/auth/logout
exports.logout = async (req, res) => {
  const user = await User.findById(req.user.id).select('tenant name email role').catch(() => null);
  if (user) await logActivity(req, { user, action: 'logout' });
  res.status(200).json({ success: true, message: 'Signed out' });
};

// @desc    Get current logged in user
// @route   GET /api/auth/me
exports.getMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id);

    // Get tenant info
    // (a super admin viewing a company gets that company: req.user.tenant)
    const tenantId = req.user.tenant || user.tenant;
    let tenant = null;
    if (tenantId) {
      tenant = await Tenant.findById(tenantId).select(
        'name slug email phone address gstNumber panNumber bankDetails businessType modules parentTenant subOrgLimit userLimit productLimit countryCode taxSettings subscription limits usage settings onboarding'
      );
    }

    res.status(200).json({
      success: true,
      data: user,
      tenant: tenant,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update user details
// @route   PUT /api/auth/updatedetails
exports.updateDetails = async (req, res, next) => {
  try {
    const fieldsToUpdate = {};
    if (req.body.name !== undefined) fieldsToUpdate.name = String(req.body.name).trim();
    if (req.body.phone !== undefined) fieldsToUpdate.phone = String(req.body.phone).trim();
    if (req.body.email !== undefined) {
      const email = String(req.body.email).trim().toLowerCase();
      const taken = await User.findOne({ email, _id: { $ne: req.user.id } }).select('_id');
      if (taken) return res.status(400).json({ success: false, message: 'This email is already used by another login' });
      fieldsToUpdate.email = email;
    }

    const user = await User.findByIdAndUpdate(req.user.id, fieldsToUpdate, {
      new: true,
      runValidators: true,
    });

    res.status(200).json({
      success: true,
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Forgot password - sends reset email
// @route   POST /api/auth/forgot-password
exports.forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Please provide an email address',
      });
    }

    // Validate email format
    if (!isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address',
      });
    }

    // Sanitize email for database query
    const sanitizedEmail = sanitizeInput(email).toLowerCase();

    const user = await User.findOne({ email: sanitizedEmail });

    // Always return success to prevent email enumeration attacks
    // In production, you would send an actual email here
    if (user) {
      // Generate reset token (crypto.randomBytes) and save to user
      const crypto = require('crypto');
      const resetToken = crypto.randomBytes(32).toString('hex');

      // Hash token and set to resetPasswordToken field
      user.resetPasswordToken = crypto.createHash('sha256').update(resetToken).digest('hex');
      user.resetPasswordExpire = Date.now() + 60 * 60 * 1000; // 1 hour
      await user.save();

      // TODO: Send email with reset link
      // For now, log the token (remove in production)
      if (process.env.NODE_ENV !== 'production') {
        console.log(`Password reset token for ${email}: ${resetToken}`);
      }

      // In production, integrate with nodemailer:
      // const resetUrl = `${process.env.PUBLIC_APP_URL}/reset-password/${resetToken}`;
      // await sendEmail({ to: user.email, subject: 'Password Reset', html: `...` });
    }

    res.status(200).json({
      success: true,
      message: 'If an account exists with this email, you will receive password reset instructions.',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Reset password using token from email
// @route   POST /api/auth/reset-password/:token
exports.resetPassword = async (req, res, next) => {
  try {
    const { password } = req.body;

    if (!password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a new password',
      });
    }

    // Validate password length
    if (!isValidPassword(password)) {
      return res.status(400).json({
        success: false,
        message: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters`,
      });
    }

    // Get hashed token
    const crypto = require('crypto');
    const resetPasswordToken = crypto.createHash('sha256').update(req.params.token).digest('hex');

    const user = await User.findOne({
      resetPasswordToken,
      resetPasswordExpire: { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired reset token',
      });
    }

    // Set new password
    user.password = password;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpire = undefined;
    await user.save();

    // Log the password reset
    await logActivity(req, { user, action: 'password_reset' });

    res.status(200).json({
      success: true,
      message: 'Password has been reset successfully',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update password
// @route   PUT /api/auth/updatepassword
exports.updatePassword = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).select('+password');

    // Check current password
    if (!(await user.matchPassword(req.body.currentPassword))) {
      return res.status(401).json({
        success: false,
        message: 'Current password is incorrect',
      });
    }

    user.password = req.body.newPassword;
    await user.save();

    sendTokenResponse(user, 200, res);
  } catch (error) {
    next(error);
  }
};

// Get token from model, create cookie and send response
const sendTokenResponse = (user, statusCode, res, tenant = null, licenseStatus = null) => {
  const token = user.getSignedJwtToken();

  const response = {
    success: true,
    token,
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone || '',
      role: user.role,
      isOwner: user.isOwner,
      permissions: user.permissions || [],
    },
  };

  if (tenant) {
    response.tenant = {
      id: tenant._id,
      name: tenant.name,
      slug: tenant.slug,
      email: tenant.email,
      subscription: {
        plan: tenant.subscription.plan,
        status: tenant.subscription.status,
        trialEndsAt: tenant.subscription.trialEndsAt,
      },
      limits: tenant.limits,
      usage: tenant.usage,
      features: tenant.features,
      modules: tenant.modules,
      parentTenant: tenant.parentTenant || null,
      subOrgLimit: tenant.subOrgLimit || 0,
      userLimit: tenant.userLimit,
      productLimit: tenant.productLimit || 0,
      countryCode: tenant.countryCode || 'IN',
      taxSettings: tenant.taxSettings || null,
      phone: tenant.phone,
      address: tenant.address,
      gstNumber: tenant.gstNumber,
      panNumber: tenant.panNumber,
      bankDetails: tenant.bankDetails,
      settings: tenant.settings,
    };
  }

  // Include license status in response
  if (licenseStatus) {
    response.license = licenseStatus;
  }

  res.status(statusCode).json(response);
};
