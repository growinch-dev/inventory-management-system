import { IndianRupee, DollarSign, PoundSterling, Euro, Banknote } from 'lucide-react';
import { currencyCode } from '../utils/country';

const ICONS = { INR: IndianRupee, USD: DollarSign, SGD: DollarSign, AUD: DollarSign, CAD: DollarSign, GBP: PoundSterling, EUR: Euro };

/** Money icon in the organization's currency (₹ / $ / £ / € / notes for the rest). */
const CurrencyIcon = (props) => {
  const Icon = ICONS[currencyCode()] || Banknote;
  return <Icon {...props} />;
};

export default CurrencyIcon;
