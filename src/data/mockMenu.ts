import { GeneratedMenu } from '@/types/menu';

export const mockMenu: GeneratedMenu = {
  carteBlanche: {
    phrase: 'Summer Lotus Reverie',
    phraseCn: '\u83B2\u97F5\u590F\u5473',
    symbol: '\u590F\u4E4B\u97F5',
  },
  manifesto: [
    'Silkworms weave through Hangzhou mist at dawn',
    'Charcoal whispers secrets from Yunnan highlands below',
    'Seasons dissolve into memory upon the tongue',
  ],
  dishes: [
    {
      name: 'Lotus Root Silk',
      nameCn: '\u4E1D\u7EF8\u85D5\u7247',
      cost: 18,
      intro: 'West Lake harvest • Precision mandoline • Jasmine vapor climax • Stillness',
      harvestCoords: '30.2489°N, 120.1541°E',
      harvestTime: '06:00 CST',
      flavorMolecule: 'Linalool',
      unitCost: '$2.40/100g',
    },
    {
      name: 'Charcoal-Kissed Duck',
      nameCn: '\u70AD\u9999\u9E2D',
      cost: 42,
      intro: 'Nanjing heritage • 66.7°C sous-vide 14h • Maillard crust • Resonance',
      harvestCoords: '32.0603°N, 118.7969°E',
      harvestTime: '04:30 CST',
      flavorMolecule: '2-Acetyl-1-pyrroline',
      unitCost: '$8.50/100g',
    },
    {
      name: 'Tea-Smoked Prawns',
      nameCn: '\u8336\u718F\u867E',
      cost: 28,
      intro: 'Dongting waters • Longjing smoke veil • Umami peak • Transcendence',
      harvestCoords: '31.0667°N, 120.7833°E',
      harvestTime: '05:15 CST',
      flavorMolecule: 'Dimethyl sulfide',
      unitCost: '$6.20/100g',
    },
    {
      name: 'Black Sesame Veil',
      nameCn: '\u9ED1\u829D\u9EBB\u8584\u7EB1',
      cost: 12,
      intro: 'Henan terroir • Stone-ground essence • Bitter-sweet crescendo • Clarity',
      harvestCoords: '34.7466°N, 113.6253°E',
      harvestTime: '08:00 CST',
      flavorMolecule: 'Sesamol',
      unitCost: '$1.80/100g',
    },
  ],
  totalCost: 100,
  chefsNotes: `This menu celebrates the zenith of summer through the lens of water-born ingredients. Each dish progresses from delicate to bold, mirroring the day's journey from dawn mist to evening fire.

The lotus root opens with meditative calm—a reminder that great cuisine begins in silence. The duck, prepared over 14 hours, represents patience rewarded. Prawns bridge land and sea, while the sesame finale returns us to earth.

Every ingredient travels less than 200km. The 67% local backbone honors the land that feeds us.`,
};
