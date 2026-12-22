/**
 * Validation utilities for Indian business forms
 */
import { MAX_AMOUNT } from '../constants';

// Indian mobile number: 10 digits starting with 6-9, optionally with +91 or 0 prefix
export const isValidIndianPhone = (phone) => {
  if (!phone) return true; // Empty is OK (optional field)
  const cleaned = phone.replace(/[\s\-\(\)]/g, '');
  // Allow +91XXXXXXXXXX, 91XXXXXXXXXX, 0XXXXXXXXXX, or just XXXXXXXXXX
  return /^(\+91|91|0)?[6-9]\d{9}$/.test(cleaned);
};

// GSTIN format: 15 characters - 2 digits (state) + 10 PAN + 1 entity + 1 Z + 1 checksum
// Example: 07AABCM1234A1Z5
export const isValidGSTIN = (gstin) => {
  if (!gstin) return true; // Empty is OK (optional field)
  const cleaned = gstin.toUpperCase().trim();
  // Basic format check: 2 digits + 5 letters + 4 digits + 1 letter + 1 digit + Z + 1 alphanumeric
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[0-9A-Z]{1}Z[0-9A-Z]{1}$/.test(cleaned);
};

// Indian pincode: exactly 6 digits, first digit 1-9
export const isValidPincode = (pincode) => {
  if (!pincode) return true; // Empty is OK (optional field)
  const cleaned = pincode.trim();
  return /^[1-9][0-9]{5}$/.test(cleaned);
};

// Email validation
export const isValidEmail = (email) => {
  if (!email) return true; // Empty is OK (optional field)
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
};

// PAN format: 5 letters + 4 digits + 1 letter
export const isValidPAN = (pan) => {
  if (!pan) return true;
  return /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan.toUpperCase().trim());
};

// IFSC code: 4 letters + 0 + 6 alphanumeric
export const isValidIFSC = (ifsc) => {
  if (!ifsc) return true;
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc.toUpperCase().trim());
};

// Validate a date is not in the future
export const isNotFutureDate = (dateStr) => {
  if (!dateStr) return true;
  const date = new Date(dateStr);
  const today = new Date();
  today.setHours(23, 59, 59, 999);
  return date <= today;
};

// Validate expiry date is after manufacturing date
export const isExpiryAfterManufacturing = (expiryDate, mfgDate) => {
  if (!expiryDate || !mfgDate) return true;
  return new Date(expiryDate) > new Date(mfgDate);
};

// Validate price is not less than cost
export const isPriceValidAgainstCost = (price, cost) => {
  if (price === undefined || price === null || price === '') return true;
  if (cost === undefined || cost === null || cost === '') return true;
  return Number(price) >= Number(cost);
};

// Format phone number for display
export const formatPhoneDisplay = (phone) => {
  if (!phone) return '';
  const cleaned = phone.replace(/[\s\-\(\)]/g, '');
  // Format as +91 XXXXX XXXXX if Indian number
  if (/^(\+91|91)?[6-9]\d{9}$/.test(cleaned)) {
    const digits = cleaned.replace(/^\+?91/, '');
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return phone;
};

// Validation error messages
export const validationMessages = {
  phone: 'Please enter a valid Indian mobile number (10 digits starting with 6-9)',
  gstin: 'Please enter a valid 15-character GSTIN (e.g., 07AABCM1234A1Z5)',
  pincode: 'Please enter a valid 6-digit pincode',
  email: 'Please enter a valid email address',
  pan: 'Please enter a valid PAN (e.g., ABCDE1234F)',
  ifsc: 'Please enter a valid IFSC code (e.g., SBIN0001234)',
  priceVsCost: 'Selling price should not be less than cost price',
  expiryVsMfg: 'Expiry date must be after manufacturing date',
  futureDate: 'Date cannot be in the future',
};

/**
 * Validate customer form data
 * @returns {Object} { isValid: boolean, errors: { field: message } }
 */
export const validateCustomerForm = (formData) => {
  const errors = {};

  if (formData.email && !isValidEmail(formData.email)) {
    errors.email = validationMessages.email;
  }

  if (formData.phone && !isValidIndianPhone(formData.phone)) {
    errors.phone = validationMessages.phone;
  }

  if (formData.gstNumber && !isValidGSTIN(formData.gstNumber)) {
    errors.gstNumber = validationMessages.gstin;
  }

  if (formData.pincode && !isValidPincode(formData.pincode)) {
    errors.pincode = validationMessages.pincode;
  }

  // Validate referral phone if provided
  if (formData.referral?.phone && !isValidIndianPhone(formData.referral.phone)) {
    errors.referralPhone = validationMessages.phone;
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
};

/**
 * Validate product form data
 * @returns {Object} { isValid: boolean, errors: { field: message }, warnings: { field: message } }
 */
export const validateProductForm = (formData) => {
  const errors = {};
  const warnings = {};

  // Required fields
  if (!String(formData.name || '').trim()) errors.name = 'Product name is required';
  if (String(formData.unitPrice ?? '').trim() === '') errors.unitPrice = 'Unit price is required';

  // Unrealistic amounts
  for (const field of ['unitPrice', 'costPrice', 'quantity', 'reorderLevel']) {
    if (!errors[field] && Number(formData[field]) > MAX_AMOUNT) {
      errors[field] = `Cannot be more than ${MAX_AMOUNT.toLocaleString('en')}`;
    }
  }

  // Price vs cost warning (not an error, but should warn)
  if (!isPriceValidAgainstCost(formData.unitPrice, formData.costPrice)) {
    warnings.unitPrice = validationMessages.priceVsCost;
  }

  // Expiry vs manufacturing date
  if (!isExpiryAfterManufacturing(formData.expiryDate, formData.manufacturingDate)) {
    errors.expiryDate = validationMessages.expiryVsMfg;
  }

  // Manufacturing date should not be in the future
  if (formData.manufacturingDate && !isNotFutureDate(formData.manufacturingDate)) {
    errors.manufacturingDate = validationMessages.futureDate;
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    warnings,
  };
};
