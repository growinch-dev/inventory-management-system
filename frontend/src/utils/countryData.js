// COPY of backend/src/config/countryData.js (ES module). Keep both in sync.
/**
 * Country data shared by backend/src/config/countries.js and frontend/src/utils/country.js
 * (copied to frontend/src/utils/countryData.js - keep both in sync).
 *
 * CURRENCIES: every country -> ISO currency code.
 * TAXES: sales tax of countries we know: [taxName, rates, defaultRate, taxIdLabel]
 *   Countries not listed start with taxName "Tax" at 0%; the GrowInch super admin can set the
 *   tax name, rates and labels of any organization (Organizations -> Country & tax).
 * DETAILS: extra labels / words for some countries.
 */
const CURRENCIES = 'AF:AFN AL:ALL DZ:DZD AD:EUR AO:AOA AG:XCD AR:ARS AM:AMD AU:AUD AT:EUR AZ:AZN BS:BSD BH:BHD BD:BDT BB:BBD BY:BYN BE:EUR BZ:BZD BJ:XOF BT:BTN BO:BOB BA:BAM BW:BWP BR:BRL BN:BND BG:EUR BF:XOF BI:BIF CV:CVE KH:KHR CM:XAF CA:CAD CF:XAF TD:XAF CL:CLP CN:CNY CO:COP KM:KMF CG:XAF CD:CDF CR:CRC CI:XOF HR:EUR CU:CUP CY:EUR CZ:CZK DK:DKK DJ:DJF DM:XCD DO:DOP EC:USD EG:EGP SV:USD GQ:XAF ER:ERN EE:EUR SZ:SZL ET:ETB FJ:FJD FI:EUR FR:EUR GA:XAF GM:GMD GE:GEL DE:EUR GH:GHS GR:EUR GD:XCD GT:GTQ GN:GNF GW:XOF GY:GYD HT:HTG HN:HNL HK:HKD HU:HUF IS:ISK IN:INR ID:IDR IR:IRR IQ:IQD IE:EUR IL:ILS IT:EUR JM:JMD JP:JPY JO:JOD KZ:KZT KE:KES KI:AUD XK:EUR KW:KWD KG:KGS LA:LAK LV:EUR LB:LBP LS:LSL LR:LRD LY:LYD LI:CHF LT:EUR LU:EUR MO:MOP MG:MGA MW:MWK MY:MYR MV:MVR ML:XOF MT:EUR MH:USD MR:MRU MU:MUR MX:MXN FM:USD MD:MDL MC:EUR MN:MNT ME:EUR MA:MAD MZ:MZN MM:MMK NA:NAD NR:AUD NP:NPR NL:EUR NZ:NZD NI:NIO NE:XOF NG:NGN KP:KPW MK:MKD NO:NOK OM:OMR PK:PKR PW:USD PS:ILS PA:PAB PG:PGK PY:PYG PE:PEN PH:PHP PL:PLN PT:EUR PR:USD QA:QAR RO:RON RU:RUB RW:RWF KN:XCD LC:XCD VC:XCD WS:WST SM:EUR ST:STN SA:SAR SN:XOF RS:RSD SC:SCR SL:SLE SG:SGD SK:EUR SI:EUR SB:SBD SO:SOS ZA:ZAR KR:KRW SS:SSP ES:EUR LK:LKR SD:SDG SR:SRD SE:SEK CH:CHF SY:SYP TW:TWD TJ:TJS TZ:TZS TH:THB TL:USD TG:XOF TO:TOP TT:TTD TN:TND TR:TRY TM:TMT TV:AUD UG:UGX UA:UAH AE:AED GB:GBP US:USD UY:UYU UZ:UZS VU:VUV VA:EUR VE:VES VN:VND YE:YER ZM:ZMW ZW:USD'
  .split(' ').map((p) => p.split(':'));

const VAT = (rates, def, id = 'VAT No.') => ['VAT', rates, def, id];
const TAXES = {
  // South Asia / Middle East
  IN: ['GST', [0, 5, 12, 18, 28], 18, 'GSTIN'],
  LK: VAT([0, 18], 18, 'VAT Reg. No.'),
  NP: VAT([0, 13], 13, 'PAN/VAT No.'),
  BD: VAT([0, 5, 7.5, 10, 15], 15, 'BIN'),
  PK: ['Sales Tax', [0, 18], 18, 'NTN/STRN'],
  AE: VAT([0, 5], 5, 'TRN'),
  SA: VAT([0, 15], 15, 'VAT No.'),
  OM: VAT([0, 5], 5, 'VATIN'),
  BH: VAT([0, 10], 10, 'VAT Account No.'),
  QA: ['Tax', [0], 0, 'Tax ID'],
  KW: ['Tax', [0], 0, 'Tax ID'],
  JO: ['GST', [0, 16], 16, 'Tax No.'],
  EG: VAT([0, 14], 14, 'Tax Reg. No.'),
  IL: VAT([0, 18], 18, 'VAT No.'),
  TR: ['KDV', [0, 1, 10, 20], 20, 'VKN'],
  // East / South-East Asia, Oceania
  SG: ['GST', [0, 9], 9, 'GST Reg. No.'],
  MY: ['SST', [0, 5, 6, 8, 10], 8, 'SST Reg. No.'],
  TH: VAT([0, 7], 7, 'Tax ID'),
  VN: VAT([0, 5, 8, 10], 10, 'Tax Code'),
  PH: VAT([0, 12], 12, 'TIN'),
  ID: ['PPN', [0, 11, 12], 12, 'NPWP'],
  CN: VAT([0, 6, 9, 13], 13, 'USCC'),
  HK: ['Tax', [0], 0, 'BR No.'],
  TW: VAT([0, 5], 5, 'UBN'),
  JP: ['Consumption Tax', [0, 8, 10], 10, 'Invoice Reg. No.'],
  KR: VAT([0, 10], 10, 'BRN'),
  AU: ['GST', [0, 10], 10, 'ABN'],
  NZ: ['GST', [0, 15], 15, 'GST No.'],
  // Europe
  GB: VAT([0, 5, 20], 20, 'VAT Reg. No.'),
  IE: VAT([0, 9, 13.5, 23], 23),
  FR: ['TVA', [0, 5.5, 10, 20], 20, 'N° TVA'],
  DE: ['MwSt', [0, 7, 19], 19, 'USt-IdNr.'],
  NL: ['BTW', [0, 9, 21], 21, 'BTW-nummer'],
  BE: VAT([0, 6, 12, 21], 21),
  LU: VAT([0, 3, 8, 14, 17], 17),
  ES: ['IVA', [0, 4, 10, 21], 21, 'NIF'],
  PT: ['IVA', [0, 6, 13, 23], 23, 'NIF'],
  IT: ['IVA', [0, 4, 5, 10, 22], 22, 'Partita IVA'],
  AT: ['USt', [0, 10, 13, 20], 20, 'UID'],
  CH: ['MWST', [0, 2.6, 3.8, 8.1], 8.1, 'UID/MWST'],
  DK: ['Moms', [0, 25], 25, 'CVR'],
  SE: ['Moms', [0, 6, 12, 25], 25, 'Momsreg.nr'],
  NO: ['MVA', [0, 12, 15, 25], 25, 'Org.nr MVA'],
  FI: ['ALV', [0, 10, 14, 25.5], 25.5, 'Y-tunnus'],
  IS: VAT([0, 11, 24], 24),
  PL: ['VAT', [0, 5, 8, 23], 23, 'NIP'],
  CZ: ['DPH', [0, 12, 21], 21, 'DIČ'],
  SK: ['DPH', [0, 5, 19, 23], 23, 'IČ DPH'],
  HU: ['ÁFA', [0, 5, 18, 27], 27, 'Adószám'],
  RO: ['TVA', [0, 11, 21], 21, 'CUI'],
  BG: ['ДДС', [0, 9, 20], 20, 'ДДС No.'],
  GR: ['ΦΠΑ', [0, 6, 13, 24], 24, 'ΑΦΜ'],
  CY: VAT([0, 5, 9, 19], 19),
  MT: VAT([0, 5, 7, 18], 18),
  HR: ['PDV', [0, 5, 13, 25], 25, 'OIB'],
  SI: ['DDV', [0, 5, 9.5, 22], 22, 'ID za DDV'],
  EE: ['KM', [0, 9, 13, 24], 24, 'KMKR'],
  LV: ['PVN', [0, 5, 12, 21], 21, 'PVN No.'],
  LT: ['PVM', [0, 5, 9, 21], 21, 'PVM kodas'],
  RS: ['PDV', [0, 10, 20], 20, 'PIB'],
  UA: ['ПДВ', [0, 7, 14, 20], 20, 'ІПН'],
  RU: ['НДС', [0, 10, 20], 20, 'ИНН'],
  // Americas
  US: ['Sales Tax', [0, 4, 5, 6, 6.25, 7, 7.25, 8, 8.25, 9, 10], 0, 'Sales Tax ID'],
  CA: ['GST/HST', [0, 5, 13, 15], 5, 'GST/HST No.'],
  MX: ['IVA', [0, 8, 16], 16, 'RFC'],
  BR: ['ICMS', [0, 7, 12, 17, 18], 18, 'CNPJ'],
  AR: ['IVA', [0, 10.5, 21], 21, 'CUIT'],
  CL: ['IVA', [0, 19], 19, 'RUT'],
  CO: ['IVA', [0, 5, 19], 19, 'NIT'],
  PE: ['IGV', [0, 18], 18, 'RUC'],
  // Africa
  ZA: VAT([0, 15], 15),
  KE: VAT([0, 8, 16], 16, 'KRA PIN'),
  NG: VAT([0, 7.5], 7.5, 'TIN'),
  GH: VAT([0, 15], 15, 'TIN'),
  TZ: VAT([0, 18], 18, 'VRN'),
  UG: VAT([0, 18], 18, 'TIN'),
  ET: VAT([0, 15], 15, 'TIN'),
  RW: VAT([0, 18], 18, 'TIN'),
  MA: ['TVA', [0, 7, 10, 14, 20], 20, 'ICE'],
  TN: ['TVA', [0, 7, 13, 19], 19, 'MF'],
};

// labels / words that differ from the general rules
const DETAILS = {
  IN: { splitTax: true, regLabel: 'PAN', itemCodeLabel: 'HSN Code', regionLabel: 'State', words: ['Rupees', 'Paise'], locale: 'en-IN' },
  AE: { regLabel: 'Trade Licence No.', regionLabel: 'Emirate', words: ['Dirhams', 'Fils'] },
  LK: { regLabel: 'BRN', regionLabel: 'Province', words: ['Rupees', 'Cents'], symbol: 'Rs' },
  MY: { regLabel: 'SSM No.', itemCodeLabel: 'Tariff Code', words: ['Ringgit', 'Sen'], symbol: 'RM' },
  SG: { regLabel: 'UEN', regionLabel: 'District', words: ['Dollars', 'Cents'], symbol: 'S$' },
  SA: { words: ['Riyals', 'Halalas'] },
  OM: { words: ['Rials', 'Baisa'] },
  QA: { words: ['Riyals', 'Dirhams'] },
  BH: { words: ['Dinars', 'Fils'] },
  KW: { words: ['Dinars', 'Fils'] },
  NP: { words: ['Rupees', 'Paisa'], symbol: 'Rs' },
  PK: { words: ['Rupees', 'Paisa'], symbol: 'Rs' },
  BD: { words: ['Taka', 'Poisha'] },
  GB: { regLabel: 'Company No.', itemCodeLabel: 'Commodity Code', regionLabel: 'County', words: ['Pounds', 'Pence'] },
  US: { regLabel: 'EIN', itemCodeLabel: 'HTS Code', regionLabel: 'State', words: ['Dollars', 'Cents'] },
  CA: { regLabel: 'Business No.', regionLabel: 'Province', words: ['Dollars', 'Cents'], symbol: 'C$' },
  AU: { regLabel: 'ACN', regionLabel: 'State', words: ['Dollars', 'Cents'], symbol: 'A$' },
  NZ: { words: ['Dollars', 'Cents'], symbol: 'NZ$' },
  ZA: { words: ['Rand', 'Cents'], symbol: 'R' },
  KE: { words: ['Shillings', 'Cents'], symbol: 'KSh' },
};

// words for currencies shared by many countries
const CURRENCY_WORDS = {
  EUR: ['Euros', 'Cents'], USD: ['Dollars', 'Cents'], XOF: ['Francs', ''], XAF: ['Francs', ''], XCD: ['Dollars', 'Cents'],
  CHF: ['Francs', 'Centimes'], JPY: ['Yen', ''], CNY: ['Yuan', 'Fen'], KRW: ['Won', ''], INR: ['Rupees', 'Paise'],
};

export { CURRENCIES, TAXES, DETAILS, CURRENCY_WORDS };
