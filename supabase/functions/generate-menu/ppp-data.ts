/**
 * PPP (Purchasing Power Parity) adjustment data for menu pricing.
 * Based on World Bank PPP conversion factors (2024 estimates).
 * 
 * Factor < 1 = higher purchasing power (cheaper locally)
 * Factor > 1 = lower purchasing power (more expensive locally)
 */

// Regional fallbacks for unlisted countries
export const REGIONAL_PPP_FALLBACKS: Record<string, number> = {
  southeast_asia: 0.50, south_asia: 0.35, east_asia: 0.75,
  eastern_europe: 0.65, central_europe: 0.95, western_europe: 1.15,
  middle_east: 0.80, north_africa: 0.45, sub_saharan_africa: 0.42,
  central_america: 0.58, south_america: 0.55, caribbean: 0.75,
  oceania: 1.10, central_asia: 0.48,
};

// Country → Region mapping for unlisted countries
export const COUNTRY_TO_REGION: Record<string, string> = {
  // Southeast Asia
  laos: "southeast_asia", cambodia: "southeast_asia", myanmar: "southeast_asia",
  brunei: "southeast_asia", "timor-leste": "southeast_asia", "east timor": "southeast_asia",
  
  // South Asia
  "sri lanka": "south_asia", nepal: "south_asia", bhutan: "south_asia",
  maldives: "south_asia", afghanistan: "south_asia",
  
  // East Asia
  mongolia: "east_asia", "north korea": "east_asia", macau: "east_asia",
  
  // Eastern Europe
  romania: "eastern_europe", bulgaria: "eastern_europe", serbia: "eastern_europe",
  bosnia: "eastern_europe", albania: "eastern_europe", montenegro: "eastern_europe",
  "north macedonia": "eastern_europe", macedonia: "eastern_europe", moldova: "eastern_europe",
  belarus: "eastern_europe", kosovo: "eastern_europe",
  
  // Central Europe
  slovakia: "central_europe", slovenia: "central_europe", estonia: "central_europe",
  latvia: "central_europe", lithuania: "central_europe",
  
  // Western Europe
  finland: "western_europe", malta: "western_europe", cyprus: "western_europe",
  
  // Middle East
  jordan: "middle_east", lebanon: "middle_east", oman: "middle_east",
  qatar: "middle_east", bahrain: "middle_east", kuwait: "middle_east",
  "saudi arabia": "middle_east", yemen: "middle_east", iraq: "middle_east",
  syria: "middle_east", iran: "middle_east",
  
  // North Africa
  morocco: "north_africa", tunisia: "north_africa", algeria: "north_africa",
  libya: "north_africa", sudan: "north_africa",
  
  // Sub-Saharan Africa
  "south africa": "sub_saharan_africa", ghana: "sub_saharan_africa", ethiopia: "sub_saharan_africa",
  tanzania: "sub_saharan_africa", uganda: "sub_saharan_africa", rwanda: "sub_saharan_africa",
  senegal: "sub_saharan_africa", "ivory coast": "sub_saharan_africa", "cote d'ivoire": "sub_saharan_africa",
  cameroon: "sub_saharan_africa", zimbabwe: "sub_saharan_africa", zambia: "sub_saharan_africa",
  botswana: "sub_saharan_africa", namibia: "sub_saharan_africa", mozambique: "sub_saharan_africa",
  angola: "sub_saharan_africa", "democratic republic of congo": "sub_saharan_africa",
  drc: "sub_saharan_africa", congo: "sub_saharan_africa",
  
  // Central America
  guatemala: "central_america", honduras: "central_america", "el salvador": "central_america",
  nicaragua: "central_america", "costa rica": "central_america", panama: "central_america",
  belize: "central_america",
  
  // South America
  uruguay: "south_america", paraguay: "south_america", bolivia: "south_america",
  ecuador: "south_america", venezuela: "south_america", guyana: "south_america",
  suriname: "south_america", "french guiana": "south_america",
  
  // Caribbean
  jamaica: "caribbean", "trinidad and tobago": "caribbean", trinidad: "caribbean",
  tobago: "caribbean", barbados: "caribbean", bahamas: "caribbean",
  cuba: "caribbean", haiti: "caribbean", "dominican republic": "caribbean",
  "puerto rico": "caribbean",
  
  // Oceania
  fiji: "oceania", "papua new guinea": "oceania", samoa: "oceania",
  tonga: "oceania", vanuatu: "oceania",
  
  // Central Asia
  kazakhstan: "central_asia", uzbekistan: "central_asia", turkmenistan: "central_asia",
  kyrgyzstan: "central_asia", tajikistan: "central_asia",
};

// Main PPP adjustment factors (compact format)
export const PPP_ADJUSTMENTS: Record<string, number> = {
  // High-cost (>1.2)
  switzerland: 1.45, zurich: 1.45, geneva: 1.45, norway: 1.38, oslo: 1.38,
  iceland: 1.35, reykjavik: 1.35, denmark: 1.32, copenhagen: 1.32, luxembourg: 1.30,
  singapore: 1.28, "hong kong": 1.25, sweden: 1.25, stockholm: 1.25, japan: 1.22, tokyo: 1.22,
  israel: 1.20, "tel aviv": 1.20,
  
  // Medium-high (1.1-1.2)
  australia: 1.18, sydney: 1.18, melbourne: 1.18, france: 1.12, paris: 1.18,
  "united kingdom": 1.15, london: 1.20, uk: 1.15, "new zealand": 1.15, auckland: 1.15,
  ireland: 1.16, dublin: 1.16, netherlands: 1.14, amsterdam: 1.16,
  austria: 1.12, vienna: 1.12, belgium: 1.13, brussels: 1.13, germany: 1.10,
  munich: 1.12, berlin: 1.08,
  
  // USD baseline (0.95-1.1)
  canada: 1.05, toronto: 1.08, vancouver: 1.10, "united states": 1.00, usa: 1.00, us: 1.00,
  "new york": 1.15, "san francisco": 1.20, "los angeles": 1.10, chicago: 1.05,
  boston: 1.12, seattle: 1.15, miami: 1.08, italy: 0.98, rome: 1.00, milan: 1.05,
  "south korea": 0.95, korea: 0.95, seoul: 0.95, dubai: 0.95, uae: 0.95,
  
  // Medium (0.75-0.95)
  spain: 0.92, madrid: 0.95, barcelona: 0.98, portugal: 0.85, lisbon: 0.88,
  greece: 0.88, athens: 0.88, taiwan: 0.82, taipei: 0.82, croatia: 0.78,
  prague: 0.78, "czech republic": 0.75, chile: 0.72, santiago: 0.75,
  
  // Lower-medium (0.6-0.75)
  poland: 0.70, warsaw: 0.72, china: 0.65, beijing: 0.72, shanghai: 0.75,
  guangzhou: 0.68, shenzhen: 0.70, chengdu: 0.62, hangzhou: 0.68,
  hungary: 0.68, budapest: 0.68, mexico: 0.62, "mexico city": 0.65,
  
  // Lower (0.45-0.6)
  brazil: 0.58, "sao paulo": 0.62, "rio de janeiro": 0.60, malaysia: 0.55,
  "kuala lumpur": 0.58, thailand: 0.52, bangkok: 0.55, peru: 0.55, lima: 0.58,
  colombia: 0.52, bogota: 0.55, philippines: 0.50, manila: 0.52,
  indonesia: 0.48, jakarta: 0.52, turkey: 0.48, istanbul: 0.52,
  
  // Very low (<0.45)
  argentina: 0.45, "buenos aires": 0.48, vietnam: 0.42, hanoi: 0.45,
  "ho chi minh": 0.45, ukraine: 0.42, kyiv: 0.45, nigeria: 0.40, lagos: 0.42,
  kenya: 0.45, nairobi: 0.48, egypt: 0.38, cairo: 0.40, india: 0.35,
  mumbai: 0.38, delhi: 0.36, bangalore: 0.37, pakistan: 0.32, karachi: 0.34,
  bangladesh: 0.30, dhaka: 0.32,
};
