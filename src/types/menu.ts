export interface AtmosphereData {
  id: string;
  name: string;
  nameCn: string;
  motif: string;
  colorAccent: string;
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

export const DEVICES = [
  'Charcoal/Open Flame',
  'Gas/Infrared',
  'Convection',
  'Sous-vide',
  'Steaming',
  'Deep-frying',
  'Smoking',
  'Pan-frying/Stir-frying',
  'Braising/Simmering',
  'Baking/Gratin',
  'Rice/Sushi',
  'Temp Monitoring',
] as const;

export const CURRENCIES = [
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'CNY', symbol: '¥', name: 'Chinese Yuan' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'GBP', symbol: '£', name: 'British Pound' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar' },
  { code: 'HKD', symbol: 'HK$', name: 'Hong Kong Dollar' },
] as const;

export const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'cn', name: '中文' },
  { code: 'bilingual', name: 'Bilingual' },
] as const;

// Currency detection based on location
export const LOCATION_CURRENCY_MAP: Record<string, string> = {
  'united states': 'USD',
  'usa': 'USD',
  'us': 'USD',
  'america': 'USD',
  'new york': 'USD',
  'los angeles': 'USD',
  'san francisco': 'USD',
  'chicago': 'USD',
  'china': 'CNY',
  'shanghai': 'CNY',
  'beijing': 'CNY',
  'guangzhou': 'CNY',
  'shenzhen': 'CNY',
  'hong kong': 'HKD',
  'australia': 'AUD',
  'sydney': 'AUD',
  'melbourne': 'AUD',
  'brisbane': 'AUD',
  'singapore': 'SGD',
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
};

export function detectCurrencyFromLocation(location: string): string | null {
  const lowerLocation = location.toLowerCase().trim();
  for (const [key, currency] of Object.entries(LOCATION_CURRENCY_MAP)) {
    if (lowerLocation.includes(key)) {
      return currency;
    }
  }
  return null;
}
