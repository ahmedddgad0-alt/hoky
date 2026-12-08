import { ArenaBackdropId, MalletStyleId, TableThemeId } from '../types/hockey';

export interface TableThemeConfig {
  id: TableThemeId;
  nameAr: string;
  surfaceCenter: string;
  surfaceEdge: string;
  lineColor: string;
  frameColor: string;
  railNeon: string;
  unlockRequirement?: string;
  unlockLabelAr?: string;
}

export const TABLE_THEMES: TableThemeConfig[] = [
  {
    id: 'classic_neon',
    nameAr: 'نيون كلاسيكي أزرق',
    surfaceCenter: '#0b2149',
    surfaceEdge: '#040b1d',
    lineColor: '#dbeafe',
    frameColor: '#0f172a',
    railNeon: '#38bdf8',
  },
  {
    id: 'cyber_emerald',
    nameAr: 'سايبر زمردي',
    surfaceCenter: '#06302b',
    surfaceEdge: '#031214',
    lineColor: '#a7f3d0',
    frameColor: '#0c191e',
    railNeon: '#10b981',
    unlockRequirement: 'goals_5',
    unlockLabelAr: 'سجّل 5 أهداف للفتح',
  },
  {
    id: 'solar_gold',
    nameAr: 'المدار الذهبي',
    surfaceCenter: '#261b08',
    surfaceEdge: '#0d0905',
    lineColor: '#fde68a',
    frameColor: '#1a140d',
    railNeon: '#f59e0b',
    unlockRequirement: 'wins_3',
    unlockLabelAr: 'حقق 3 انتصارات للفتح',
  },
  {
    id: 'obsidian_ruby',
    nameAr: 'الأوبسيديان الياقوتي',
    surfaceCenter: '#2b091c',
    surfaceEdge: '#0a040c',
    lineColor: '#fbcfe8',
    frameColor: '#140915',
    railNeon: '#f43f5e',
    unlockRequirement: 'hard_win',
    unlockLabelAr: 'اهزم الكمبيوتر بالمستوى الصعب',
  },
];

export const PUCK_COLORS: Array<{ hex: string; nameAr: string; unlockRequirement?: string; unlockLabelAr?: string }> = [
  { hex: '#00f0ff', nameAr: 'سماوي كهربائي' },
  { hex: '#ff2bd6', nameAr: 'أرجواني نيون' },
  { hex: '#f59e0b', nameAr: 'ذهبي متوهج', unlockRequirement: 'goals_5', unlockLabelAr: 'سجّل 5 أهداف' },
  { hex: '#22c55e', nameAr: 'أخضر ليزر', unlockRequirement: 'wins_3', unlockLabelAr: '3 انتصارات' },
  { hex: '#ffffff', nameAr: 'أبيض بلاتيني', unlockRequirement: 'clean_sheet', unlockLabelAr: 'فوز بشباك نظيفة' },
];

export const MALLET_STYLES: Array<{
  id: MalletStyleId;
  nameAr: string;
  descAr: string;
  unlockRequirement?: string;
  unlockLabelAr?: string;
}> = [
  {
    id: 'classic_pro',
    nameAr: 'برو الزجاجي الكلاسيكي',
    descAr: 'حافة مضيئة دائرية مع قبة زجاجية مصقولة',
  },
  {
    id: 'cyber_ring',
    nameAr: 'الحلقة المزدوجة (Cyber Ring)',
    descAr: 'حلقات طاقة مزدوجة ومقبض توربيني',
    unlockRequirement: 'wins_1',
    unlockLabelAr: 'حقق فوزاً واحداً للفتح',
  },
  {
    id: 'blade_prism',
    nameAr: 'منشور النصل (Blade Prism)',
    descAr: 'تصميم هندسي حاد بلمعان معدني فاخر',
    unlockRequirement: 'hard_win',
    unlockLabelAr: 'اهزم المستوى الصعب للفتح',
  },
];

export const ARENA_BACKDROPS: Array<{ id: ArenaBackdropId; nameAr: string; skyHex: string; ringHex: string }> = [
  { id: 'deep_grid', nameAr: 'شبكة الفضاء العميق', skyHex: '#040712', ringHex: '#1d4ed8' },
  { id: 'star_vault', nameAr: 'قبة النجوم المستقبلية', skyHex: '#060516', ringHex: '#7c3aed' },
  { id: 'pulse_ring', nameAr: 'حلبة النبض الأزرق', skyHex: '#030d18', ringHex: '#0891b2' },
];
