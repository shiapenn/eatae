import type { VisualIdentity } from "@/data/cultural-events/visualIdentity";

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
  /** @deprecated Use `cookingMethods` — kept as permanent legacy alias for saved menus. */
  devices: string[];
  specialIngredient: string;
  language: "en" | "cn";
  atmosphere?: string;
  atmosphereData?: AtmosphereData;
  /** @deprecated Use `preferencesByCategory.allergens` — legacy alias. */
  allergens?: string[];
  /** @deprecated Use `preferencesByCategory` — legacy alias. */
  restrictions?: string[];
  // ── Step 2 Expansion (Phase 4) ──
  cookingMethods?: string[];
  customCookingMethods?: string[];
  preferencesByCategory?: Record<string, string[]>;
  customPreferences?: Record<string, string[]>;
  ethicalDiet?: string;
  spiceTolerance?: string;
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
  "stir-frying",
  "boiling",
  "steaming",
  "pan-frying",
  "simmering",
  "roasting",
  "baking",
  "deep-frying",
  "sauteing",
  "shallow-fry",
  "grilling",
  "gratin",
  "braising",
  "pressure-cooking",
  "slow-cooking",
  "poaching",
  "blanching",
  "microwaving",
  "convection-cooking",
  "induction-cooking",
  "en-papillote",
  "broiling",
  "rice-sushi-prep",
  "tempura",
  "tostada",
  "coconut-milk-stew",
  "wok-cooking",
  "char-grill",
  "asado",
  "claypot-cooking",
  "fermentation",
  "canning-pickling",
  "cold-brew",
  "smoking-hot",
  "smoking-cold",
  "sous-vide",
  "flambe",
  "rotisserie-cooking",
  "shawarma",
  "tandoori",
  "griddle-cooking",
] as const;

// Premium devices (Category=Premium in the spreadsheet)
export const PREMIUM_DEVICES = [
  "rice-sushi-prep",
  "tempura",
  "asado",
  "claypot-cooking",
  "fermentation",
  "canning-pickling",
  "smoking-hot",
  "smoking-cold",
  "sous-vide",
  "flambe",
  "rotisserie-cooking",
  "shawarma",
  "tandoori",
] as const;

export const CURRENCIES = [
  { code: "AED", symbol: "د.إ", name: "UAE Dirham" },
  { code: "AFN", symbol: "؋", name: "Afghan Afghani" },
  { code: "ALL", symbol: "L", name: "Albanian Lek" },
  { code: "AOA", symbol: "Kz", name: "Angolan Kwanza" },
  { code: "ARS", symbol: "AR$", name: "Argentine Peso" },
  { code: "AUD", symbol: "A$", name: "Australian Dollar" },
  { code: "BAM", symbol: "KM", name: "Bosnia Mark" },
  { code: "BBD", symbol: "Bds$", name: "Barbadian Dollar" },
  { code: "BDT", symbol: "৳", name: "Bangladeshi Taka" },
  { code: "BGN", symbol: "лв", name: "Bulgarian Lev" },
  { code: "BHD", symbol: ".د.ب", name: "Bahraini Dinar" },
  { code: "BND", symbol: "B$", name: "Brunei Dollar" },
  { code: "BOB", symbol: "Bs.", name: "Bolivian Boliviano" },
  { code: "BRL", symbol: "R$", name: "Brazilian Real" },
  { code: "BSD", symbol: "B$", name: "Bahamian Dollar" },
  { code: "BTN", symbol: "Nu.", name: "Bhutanese Ngultrum" },
  { code: "BWP", symbol: "P", name: "Botswanan Pula" },
  { code: "BYN", symbol: "Br", name: "Belarusian Ruble" },
  { code: "BZD", symbol: "BZ$", name: "Belize Dollar" },
  { code: "CAD", symbol: "C$", name: "Canadian Dollar" },
  { code: "CDF", symbol: "FC", name: "Congolese Franc" },
  { code: "CHF", symbol: "CHF", name: "Swiss Franc" },
  { code: "CLP", symbol: "CL$", name: "Chilean Peso" },
  { code: "CNY", symbol: "¥", name: "Chinese Yuan" },
  { code: "COP", symbol: "COL$", name: "Colombian Peso" },
  { code: "CRC", symbol: "₡", name: "Costa Rican Colón" },
  { code: "CUP", symbol: "₱", name: "Cuban Peso" },
  { code: "CZK", symbol: "Kč", name: "Czech Koruna" },
  { code: "DKK", symbol: "kr", name: "Danish Krone" },
  { code: "DOP", symbol: "RD$", name: "Dominican Peso" },
  { code: "DZD", symbol: "د.ج", name: "Algerian Dinar" },
  { code: "EGP", symbol: "E£", name: "Egyptian Pound" },
  { code: "ETB", symbol: "Br", name: "Ethiopian Birr" },
  { code: "EUR", symbol: "€", name: "Euro" },
  { code: "FJD", symbol: "FJ$", name: "Fijian Dollar" },
  { code: "GBP", symbol: "£", name: "British Pound" },
  { code: "GHS", symbol: "GH₵", name: "Ghanaian Cedi" },
  { code: "GTQ", symbol: "Q", name: "Guatemalan Quetzal" },
  { code: "GYD", symbol: "G$", name: "Guyanese Dollar" },
  { code: "HKD", symbol: "HK$", name: "Hong Kong Dollar" },
  { code: "HNL", symbol: "L", name: "Honduran Lempira" },
  { code: "HTG", symbol: "G", name: "Haitian Gourde" },
  { code: "HUF", symbol: "Ft", name: "Hungarian Forint" },
  { code: "IDR", symbol: "Rp", name: "Indonesian Rupiah" },
  { code: "ILS", symbol: "₪", name: "Israeli Shekel" },
  { code: "INR", symbol: "₹", name: "Indian Rupee" },
  { code: "IQD", symbol: "ع.د", name: "Iraqi Dinar" },
  { code: "IRR", symbol: "﷼", name: "Iranian Rial" },
  { code: "ISK", symbol: "kr", name: "Icelandic Króna" },
  { code: "JMD", symbol: "J$", name: "Jamaican Dollar" },
  { code: "JOD", symbol: "JD", name: "Jordanian Dinar" },
  { code: "JPY", symbol: "¥", name: "Japanese Yen" },
  { code: "KES", symbol: "KSh", name: "Kenyan Shilling" },
  { code: "KGS", symbol: "сом", name: "Kyrgyzstani Som" },
  { code: "KHR", symbol: "៛", name: "Cambodian Riel" },
  { code: "KPW", symbol: "₩", name: "North Korean Won" },
  { code: "KRW", symbol: "₩", name: "South Korean Won" },
  { code: "KWD", symbol: "د.ك", name: "Kuwaiti Dinar" },
  { code: "KZT", symbol: "₸", name: "Kazakhstani Tenge" },
  { code: "LAK", symbol: "₭", name: "Lao Kip" },
  { code: "LBP", symbol: "ل.ل", name: "Lebanese Pound" },
  { code: "LKR", symbol: "Rs", name: "Sri Lankan Rupee" },
  { code: "LYD", symbol: "ل.د", name: "Libyan Dinar" },
  { code: "MAD", symbol: "د.م.", name: "Moroccan Dirham" },
  { code: "MDL", symbol: "L", name: "Moldovan Leu" },
  { code: "MKD", symbol: "ден", name: "Macedonian Denar" },
  { code: "MMK", symbol: "K", name: "Myanmar Kyat" },
  { code: "MNT", symbol: "₮", name: "Mongolian Tugrik" },
  { code: "MOP", symbol: "MOP$", name: "Macanese Pataca" },
  { code: "MVR", symbol: "Rf", name: "Maldivian Rufiyaa" },
  { code: "MXN", symbol: "Mex$", name: "Mexican Peso" },
  { code: "MYR", symbol: "RM", name: "Malaysian Ringgit" },
  { code: "MZN", symbol: "MT", name: "Mozambican Metical" },
  { code: "NAD", symbol: "N$", name: "Namibian Dollar" },
  { code: "NGN", symbol: "₦", name: "Nigerian Naira" },
  { code: "NIO", symbol: "C$", name: "Nicaraguan Córdoba" },
  { code: "NOK", symbol: "kr", name: "Norwegian Krone" },
  { code: "NPR", symbol: "Rs", name: "Nepalese Rupee" },
  { code: "NZD", symbol: "NZ$", name: "New Zealand Dollar" },
  { code: "OMR", symbol: "ر.ع.", name: "Omani Rial" },
  { code: "PEN", symbol: "S/", name: "Peruvian Sol" },
  { code: "PGK", symbol: "K", name: "Papua New Guinean Kina" },
  { code: "PHP", symbol: "₱", name: "Philippine Peso" },
  { code: "PKR", symbol: "₨", name: "Pakistani Rupee" },
  { code: "PLN", symbol: "zł", name: "Polish Zloty" },
  { code: "PYG", symbol: "₲", name: "Paraguayan Guarani" },
  { code: "QAR", symbol: "ر.ق", name: "Qatari Riyal" },
  { code: "RON", symbol: "lei", name: "Romanian Leu" },
  { code: "RSD", symbol: "din.", name: "Serbian Dinar" },
  { code: "RWF", symbol: "RF", name: "Rwandan Franc" },
  { code: "SAR", symbol: "﷼", name: "Saudi Riyal" },
  { code: "SDG", symbol: "ج.س.", name: "Sudanese Pound" },
  { code: "SEK", symbol: "kr", name: "Swedish Krona" },
  { code: "SGD", symbol: "S$", name: "Singapore Dollar" },
  { code: "SRD", symbol: "$", name: "Surinamese Dollar" },
  { code: "SYP", symbol: "£S", name: "Syrian Pound" },
  { code: "THB", symbol: "฿", name: "Thai Baht" },
  { code: "TJS", symbol: "SM", name: "Tajikistani Somoni" },
  { code: "TMT", symbol: "T", name: "Turkmen Manat" },
  { code: "TND", symbol: "د.ت", name: "Tunisian Dinar" },
  { code: "TOP", symbol: "T$", name: "Tongan Paʻanga" },
  { code: "TRY", symbol: "₺", name: "Turkish Lira" },
  { code: "TTD", symbol: "TT$", name: "Trinidad Dollar" },
  { code: "TWD", symbol: "NT$", name: "New Taiwan Dollar" },
  { code: "TZS", symbol: "TSh", name: "Tanzanian Shilling" },
  { code: "UAH", symbol: "₴", name: "Ukrainian Hryvnia" },
  { code: "UGX", symbol: "USh", name: "Ugandan Shilling" },
  { code: "USD", symbol: "$", name: "US Dollar" },
  { code: "UYU", symbol: "$U", name: "Uruguayan Peso" },
  { code: "UZS", symbol: "сўм", name: "Uzbekistani Som" },
  { code: "VES", symbol: "Bs.S", name: "Venezuelan Bolívar" },
  { code: "VND", symbol: "₫", name: "Vietnamese Dong" },
  { code: "VUV", symbol: "VT", name: "Vanuatu Vatu" },
  { code: "WST", symbol: "WS$", name: "Samoan Tala" },
  { code: "XAF", symbol: "FCFA", name: "Central African CFA" },
  { code: "XOF", symbol: "CFA", name: "West African CFA" },
  { code: "YER", symbol: "﷼", name: "Yemeni Rial" },
  { code: "ZAR", symbol: "R", name: "South African Rand" },
  { code: "ZMW", symbol: "ZK", name: "Zambian Kwacha" },
  { code: "ZWL", symbol: "Z$", name: "Zimbabwean Dollar" },
] as const;

// Future expansion: add new single-select languages here.
// `MenuInput.language` is a string-literal union — keep these `code` values in sync.
export const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "cn", name: "\u4E2D\u6587" },
] as const;

// Currency detection based on location (fast offline heuristics)
export const LOCATION_CURRENCY_MAP: Record<string, string> = {
  // USA
  "united states": "USD",
  usa: "USD",
  us: "USD",
  america: "USD",
  "new york": "USD",
  "los angeles": "USD",
  "san francisco": "USD",
  chicago: "USD",

  // China / HK / SG
  china: "CNY",
  shanghai: "CNY",
  beijing: "CNY",
  guangzhou: "CNY",
  shenzhen: "CNY",
  "hong kong": "HKD",
  singapore: "SGD",

  // AU / NZ / CA
  australia: "AUD",
  sydney: "AUD",
  melbourne: "AUD",
  brisbane: "AUD",
  "new zealand": "NZD",
  auckland: "NZD",
  wellington: "NZD",
  canada: "CAD",
  toronto: "CAD",
  vancouver: "CAD",

  // UK / EU
  uk: "GBP",
  "united kingdom": "GBP",
  london: "GBP",
  manchester: "GBP",
  europe: "EUR",
  france: "EUR",
  germany: "EUR",
  italy: "EUR",
  spain: "EUR",
  paris: "EUR",
  berlin: "EUR",
  rome: "EUR",
  madrid: "EUR",

  // East Asia
  japan: "JPY",
  tokyo: "JPY",
  osaka: "JPY",
  korea: "KRW",
  "south korea": "KRW",
  seoul: "KRW",
  thailand: "THB",
  bangkok: "THB",
  taiwan: "TWD",
  taipei: "TWD",

  // Southeast Asia
  vietnam: "VND",
  "ho chi minh": "VND",
  hanoi: "VND",
  indonesia: "IDR",
  jakarta: "IDR",
  malaysia: "MYR",
  "kuala lumpur": "MYR",
  philippines: "PHP",
  manila: "PHP",

  // South America
  peru: "PEN",
  lima: "PEN",
  brazil: "BRL",
  "sao paulo": "BRL",
  "rio de janeiro": "BRL",
  colombia: "COP",
  bogota: "COP",
  argentina: "ARS",
  "buenos aires": "ARS",
  chile: "CLP",
  santiago: "CLP",
  mexico: "MXN",
  "mexico city": "MXN",

  // Middle East
  dubai: "AED",
  uae: "AED",
  "saudi arabia": "SAR",
  riyadh: "SAR",

  // Africa
  "south africa": "ZAR",
  johannesburg: "ZAR",
  "cape town": "ZAR",

  // Europe extras
  switzerland: "CHF",
  zurich: "CHF",
  geneva: "CHF",
  sweden: "SEK",
  stockholm: "SEK",
  norway: "NOK",
  oslo: "NOK",
  denmark: "DKK",
  copenhagen: "DKK",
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
