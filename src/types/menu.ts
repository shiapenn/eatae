import type { VisualIdentity } from '@/data/cultural-events/visualIdentity';

export interface AtmosphereData {
  id: string;
  name: string;
  nameCn: string;
  motif: string;
  colorAccent: string;
  // Enhanced visual identity for PDF/web styling
  visualIdentity?: VisualIdentity;
}

export interface MenuInput {
  location: string;
  date: string;
  budget: number;
  currency: string;
  persons: number;
  devices: string[];
  specialIngredient: string;
  language: 'en' | 'cn' | 'bilingual';
  atmosphere?: string;
  atmosphereData?: AtmosphereData;
  allergens?: string[];
  restrictions?: string[];
}

export interface Recipe {
  ingredients: string[];
  steps: string[];
  cookingTime: string;
  servings: string;
  tips: string;
}

export interface Dish {
  name: string;
  nameCn?: string;
  cost: number;
  intro: string;
  harvestCoords?: string;
  harvestTime?: string;
  flavorMolecule?: string;
  unitCost?: string;
  recipe?: Recipe;
}

export interface GeneratedMenu {
  carteBlanche: {
    phrase: string;
    phraseCn?: string;
    symbol: string;
  };
  manifesto: string[];
  dishes: Dish[];
  totalCost: number;
  chefsNotes?: string;
}

// Device IDs - ordered as per Eatae_Cooking_Device.xlsx
export const DEVICES = [
  'stir-frying',
  'boiling',
  'steaming',
  'pan-frying',
  'simmering',
  'roasting',
  'baking',
  'deep-frying',
  'sauteing',
  'shallow-fry',
  'grilling',
  'gratin',
  'braising',
  'pressure-cooking',
  'slow-cooking',
  'poaching',
  'blanching',
  'microwaving',
  'convection-cooking',
  'induction-cooking',
  'en-papillote',
  'broiling',
  'rice-sushi-prep',
  'tempura',
  'tostada',
  'coconut-milk-stew',
  'wok-cooking',
  'char-grill',
  'asado',
  'claypot-cooking',
  'fermentation',
  'canning-pickling',
  'cold-brew',
  'smoking-hot',
  'smoking-cold',
  'sous-vide',
  'flambe',
  'rotisserie-cooking',
  'shawarma',
  'tandoori',
  'griddle-cooking',
] as const;

// Premium devices (Category=Premium in the spreadsheet)
export const PREMIUM_DEVICES = [
  'rice-sushi-prep',
  'tempura',
  'asado',
  'claypot-cooking',
  'fermentation',
  'canning-pickling',
  'smoking-hot',
  'smoking-cold',
  'sous-vide',
  'flambe',
  'rotisserie-cooking',
  'shawarma',
  'tandoori',
] as const;

export const CURRENCIES = [
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'EUR', symbol: '\u20AC', name: 'Euro' },
  { code: 'GBP', symbol: '\u00A3', name: 'British Pound' },
  { code: 'CNY', symbol: '\u00A5', name: 'Chinese Yuan' },
  { code: 'JPY', symbol: '\u00A5', name: 'Japanese Yen' },
  { code: 'KRW', symbol: '\u20A9', name: 'South Korean Won' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
  { code: 'NZD', symbol: 'NZ$', name: 'New Zealand Dollar' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar' },
  { code: 'HKD', symbol: 'HK$', name: 'Hong Kong Dollar' },
  { code: 'TWD', symbol: 'NT$', name: 'New Taiwan Dollar' },
  { code: 'THB', symbol: '\u0E3F', name: 'Thai Baht' },
  { code: 'INR', symbol: '\u20B9', name: 'Indian Rupee' },
  { code: 'IDR', symbol: 'Rp', name: 'Indonesian Rupiah' },
  { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit' },
  { code: 'PHP', symbol: '\u20B1', name: 'Philippine Peso' },
  { code: 'VND', symbol: '\u20AB', name: 'Vietnamese Dong' },
  { code: 'PEN', symbol: 'S/', name: 'Peruvian Sol' },
  { code: 'CLP', symbol: 'CL$', name: 'Chilean Peso' },
  { code: 'COP', symbol: 'COL$', name: 'Colombian Peso' },
  { code: 'ARS', symbol: 'AR$', name: 'Argentine Peso' },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc' },
  { code: 'SEK', symbol: 'kr', name: 'Swedish Krona' },
  { code: 'NOK', symbol: 'kr', name: 'Norwegian Krone' },
  { code: 'DKK', symbol: 'kr', name: 'Danish Krone' },
  { code: 'BRL', symbol: 'R$', name: 'Brazilian Real' },
  { code: 'MXN', symbol: 'Mex$', name: 'Mexican Peso' },
  { code: 'ZAR', symbol: 'R', name: 'South African Rand' },
  { code: 'AED', symbol: '\u062F.\u0625', name: 'UAE Dirham' },
  { code: 'SAR', symbol: '\uFDFC', name: 'Saudi Riyal' },
] as const;

export const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'cn', name: '\u4E2D\u6587' },
  { code: 'bilingual', name: 'Bilingual' },
] as const;

// Currency detection based on location (fast offline heuristics)
export const LOCATION_CURRENCY_MAP: Record<string, string> = {
  // USA
  'united states': 'USD',
  'usa': 'USD',
  'us': 'USD',
  'america': 'USD',
  'new york': 'USD',
  'los angeles': 'USD',
  'san francisco': 'USD',
  'chicago': 'USD',

  // China / HK / SG
  'china': 'CNY',
  'shanghai': 'CNY',
  'beijing': 'CNY',
  'guangzhou': 'CNY',
  'shenzhen': 'CNY',
  'hong kong': 'HKD',
  'singapore': 'SGD',

  // AU / NZ / CA
  'australia': 'AUD',
  'sydney': 'AUD',
  'melbourne': 'AUD',
  'brisbane': 'AUD',
  'new zealand': 'NZD',
  'auckland': 'NZD',
  'wellington': 'NZD',
  'canada': 'CAD',
  'toronto': 'CAD',
  'vancouver': 'CAD',

  // UK / EU
  'uk': 'GBP',
  'united kingdom': 'GBP',
  'london': 'GBP',
  'manchester': 'GBP',
  'europe': 'EUR',
  'france': 'EUR',
  'germany': 'EUR',
  'italy': 'EUR',
  'spain': 'EUR',
  'paris': 'EUR',
  'berlin': 'EUR',
  'rome': 'EUR',
  'madrid': 'EUR',

  // East Asia
  'japan': 'JPY',
  'tokyo': 'JPY',
  'osaka': 'JPY',
  'korea': 'KRW',
  'south korea': 'KRW',
  'seoul': 'KRW',
  'thailand': 'THB',
  'bangkok': 'THB',
  'taiwan': 'TWD',
  'taipei': 'TWD',

  // Southeast Asia
  'vietnam': 'VND',
  'ho chi minh': 'VND',
  'hanoi': 'VND',
  'indonesia': 'IDR',
  'jakarta': 'IDR',
  'malaysia': 'MYR',
  'kuala lumpur': 'MYR',
  'philippines': 'PHP',
  'manila': 'PHP',

  // South America
  'peru': 'PEN',
  'lima': 'PEN',
  'brazil': 'BRL',
  'sao paulo': 'BRL',
  'rio de janeiro': 'BRL',
  'colombia': 'COP',
  'bogota': 'COP',
  'argentina': 'ARS',
  'buenos aires': 'ARS',
  'chile': 'CLP',
  'santiago': 'CLP',
  'mexico': 'MXN',
  'mexico city': 'MXN',

  // Middle East
  'dubai': 'AED',
  'uae': 'AED',
  'saudi arabia': 'SAR',
  'riyadh': 'SAR',

  // Africa
  'south africa': 'ZAR',
  'johannesburg': 'ZAR',
  'cape town': 'ZAR',

  // Europe extras
  'switzerland': 'CHF',
  'zurich': 'CHF',
  'geneva': 'CHF',
  'sweden': 'SEK',
  'stockholm': 'SEK',
  'norway': 'NOK',
  'oslo': 'NOK',
  'denmark': 'DKK',
  'copenhagen': 'DKK',
};

export function detectCurrencyFromLocation(location: string): string | null {
  const lowerLocation = location.toLowerCase().trim();
  
  // Sort keys by length (longest first) to prioritize specific matches
  // e.g., "hong kong" should match before "china" in "Hong Kong, China"
  const sortedKeys = Object.keys(LOCATION_CURRENCY_MAP).sort((a, b) => b.length - a.length);
  
  for (const key of sortedKeys) {
    if (lowerLocation.includes(key)) {
      return LOCATION_CURRENCY_MAP[key];
    }
  }
  return null;
}
