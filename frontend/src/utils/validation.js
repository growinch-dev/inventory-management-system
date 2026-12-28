/**
 * Validation utilities for the forms. Phone, tax and postal numbers follow the organization's country.
 */
import { MAX_AMOUNT } from '../constants';
import { country, taxIdLabel } from './country';

const inIndia = () => country().code === 'IN';

// India: 10 digits starting with 6-9, optionally with +91, 91 or 0. Other countries, and numbers with
// another country's +code: 7 to 15 digits.
export const isValidPhone = (phone) => {
  if (!phone) return true; // Empty is OK (optional field)
  const cleaned = phone.replace(/[\s\-().]/g, '');
  if (inIndia() && !/^\+(?!91)/.test(cleaned)) return /^(\+91|91|0)?[6-9]\d{9}$/.test(cleaned);
  return /^\+?\d{7,15}$/.test(cleaned);
};

// India: GSTIN, e.g. 07AABCM1234A1Z5. UAE: TRN of 15 digits. Elsewhere: 5 to 20 letters and digits.
export const isValidTaxId = (taxId) => {
  if (!taxId) return true;
  const cleaned = taxId.toUpperCase().trim();
  if (inIndia()) return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[0-9A-Z]{1}Z[0-9A-Z]{1}$/.test(cleaned);
  if (country().code === 'AE') return /^\d{15}$/.test(cleaned.replace(/[\s-]/g, ''));
  return /^(?=.*\d)[A-Z0-9][A-Z0-9 ./-]{4,19}$/.test(cleaned);
};
export const taxIdMaxLength = () => (inIndia() ? 15 : 20);

// India: 6 digits. Elsewhere: up to 10 letters and digits with at least one digit.
export const isValidPincode = (pincode) => {
  if (!pincode) return true;
  const cleaned = pincode.trim();
  return inIndia() ? /^[1-9][0-9]{5}$/.test(cleaned) : /^(?=.*\d)[A-Z0-9][A-Z0-9 -]{1,9}$/i.test(cleaned);
};
export const pincodeMaxLength = () => (inIndia() ? 6 : 10);
/** Typing in a postal code box: digits only in India */
export const cleanPincode = (value) => (inIndia() ? value.replace(/\D/g, '') : value);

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
  get phone() {
    return inIndia() ? 'Please enter a valid Indian mobile number (10 digits starting with 6-9)' : 'Please enter a valid phone number';
  },
  get taxId() {
    if (inIndia()) return 'Please enter a valid 15-character GSTIN (e.g., 07AABCM1234A1Z5)';
    return country().code === 'AE' ? `Please enter a valid ${taxIdLabel()} (15 digits)` : `Please enter a valid ${taxIdLabel()}`;
  },
  get pincode() {
    return inIndia() ? 'Please enter a valid 6-digit pincode' : 'Please enter a valid postal code';
  },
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

  if (formData.phone && !isValidPhone(formData.phone)) {
    errors.phone = validationMessages.phone;
  }

  if (formData.gstNumber && !isValidTaxId(formData.gstNumber)) {
    errors.gstNumber = validationMessages.taxId;
  }

  if (formData.pincode && !isValidPincode(formData.pincode)) {
    errors.pincode = validationMessages.pincode;
  }

  // Validate referral phone if provided
  if (formData.referral?.phone && !isValidPhone(formData.referral.phone)) {
    errors.referralPhone = validationMessages.phone;
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
};

/** Validate warehouse form data */
export const validateWarehouseForm = (formData) => {
  const errors = {};
  if (!isValidPhone(formData.contactPhone)) errors.contactPhone = validationMessages.phone;
  if (!isValidEmail(formData.contactEmail)) errors.contactEmail = validationMessages.email;
  if (!isValidPincode(formData.pincode)) errors.pincode = validationMessages.pincode;
  for (const [open, close] of [['weekdayOpen', 'weekdayClose'], ['weekendOpen', 'weekendClose']]) {
    if (formData[open] && formData[close] && formData[close] <= formData[open]) {
      errors[close] = 'Closing time must be after opening time';
    }
  }
  return { isValid: Object.keys(errors).length === 0, errors };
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
