/**
 * Design Tokens: Moods
 * Emotional/atmospheric mood definitions
 */

export interface MoodToken {
  id: string;
  name: string;
  nameCn: string;
  description: string;
  characteristics: string[];
}

export const MOOD_TOKENS: Record<string, MoodToken> = {
  'celebration': {
    id: 'celebration',
    name: 'Celebration',
    nameCn: '\u5E86\u5178',
    description: 'Festive and joyous atmosphere',
    characteristics: ['vibrant', 'warm', 'energetic', 'abundant'],
  },
  'reunion': {
    id: 'reunion',
    name: 'Reunion',
    nameCn: '\u56E2\u5706',
    description: 'Warmth of family gathering',
    characteristics: ['cozy', 'nostalgic', 'loving', 'harmonious'],
  },
  'romance': {
    id: 'romance',
    name: 'Romance',
    nameCn: '\u6D6A\u6F2B',
    description: 'Romantic and dreamy atmosphere',
    characteristics: ['delicate', 'poetic', 'tender', 'starlit'],
  },
  'remembrance': {
    id: 'remembrance',
    name: 'Remembrance',
    nameCn: '\u7EAA\u5FF5',
    description: 'Solemn reflection and honor',
    characteristics: ['peaceful', 'reverent', 'contemplative', 'respectful'],
  },
  'awakening': {
    id: 'awakening',
    name: 'Awakening',
    nameCn: '\u82CF\u9192',
    description: 'New beginnings and fresh starts',
    characteristics: ['fresh', 'hopeful', 'energizing', 'verdant'],
  },
  'abundance': {
    id: 'abundance',
    name: 'Abundance',
    nameCn: '\u4E30\u6536',
    description: 'Harvest and gratitude',
    characteristics: ['golden', 'fulfilling', 'grateful', 'bountiful'],
  },
  'serenity': {
    id: 'serenity',
    name: 'Serenity',
    nameCn: '\u5B81\u9759',
    description: 'Calm and peaceful tranquility',
    characteristics: ['quiet', 'meditative', 'balanced', 'crystalline'],
  },
  'mystery': {
    id: 'mystery',
    name: 'Mystery',
    nameCn: '\u795E\u79D8',
    description: 'Mystical and spiritual atmosphere',
    characteristics: ['ethereal', 'ancient', 'transcendent', 'luminous'],
  },
  'warmth': {
    id: 'warmth',
    name: 'Warmth',
    nameCn: '\u6E29\u6696',
    description: 'Cozy winter comfort',
    characteristics: ['comforting', 'nurturing', 'protective', 'intimate'],
  },
};

export type MoodId = keyof typeof MOOD_TOKENS;
