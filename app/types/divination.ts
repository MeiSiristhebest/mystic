/**
 * Global Divination Types
 */

import type { QimenChart } from '@/lib/qimen/engine';

export type MessageRole = 'user' | 'model' | 'system';

export interface Message {
  role: MessageRole;
  content: string;
}

export type DivinationType = 
  | 'tarot' 
  | 'iching' 
  | 'bazi' 
  | 'daily' 
  | 'astrology' 
  | 'vedic'
  | 'renji'
  | 'face_reading' 
  | 'palm_reading'
  | 'shadow_work' 
  | 'synastry' 
  | 'subconscious' 
  | 'time' 
  | 'mirror' 
  | 'collective_mirror' 
  | 'unified';


// --- Specific Detail Schemas ---

export interface TarotCard {
  id: string;
  name: string;
  englishName: string;
  image: string;
  rank: string;
  arcana: 'Major' | 'Minor';
  suit?: string;
  isReversed: boolean;
  keywords: { upright: string[]; reversed: string[] };
  coreTheme: string;
  mythology?: string;
  loveIntimacy?: string;
  careerWealth?: string;
  somaticEnergy?: string;
  soulBlueprint?: string;
}

export interface TarotDetails {
  type: 'tarot';
  text: string;
  cards: TarotCard[];
  mode?: string;
  spread?: string;
  question?: string;
  echo?: string;
  messages: Message[];
}

export interface BaziDetails {
  type: 'bazi';
  text: string;
  mode?: 'bazi' | 'ziwei' | 'liunian';
  birthDate?: string;
  birthTime?: string;
  gender?: string;
  fullName?: string;
  birthPlace?: string;
  echo?: string;
  messages: Message[];
}

/** 易经记录的数据：只有奇门记录可以带盘面。 */
export type IChingDetailsData =
  | {
      method: 'liuyao' | 'meihua';
      question?: string;
      hexagrams?: number[];
      num1?: number;
      num2?: number;
      qimen?: never;
    }
  | {
      method: 'qimen';
      question?: string;
      hexagrams?: number[];
      num1?: number;
      num2?: number;
      /** 奇门盘面，保存后可复原原始盘面 */
      qimen?: QimenChart;
    };

export interface IChingDetails {
  type: 'iching';
  text: string;
  data?: IChingDetailsData;
  echo?: string;
  messages: Message[];
}

export interface DailyDetails {
  type: 'daily';
  text: string;
  sign: string;
  echo?: string;
  messages: Message[];
}

export interface AstrologyDetails {
  type: 'astrology';
  text: string;
  zodiac?: string;
  mode?: string;
  echo?: string;
  messages: Message[];
}

// ... Additional schemas can be added here ...

export interface GenericDetails {
  type: string;
  text: string;
  messages: Message[];
  [key: string]: any;
}

export type JourneyDetails = 
  | TarotDetails 
  | BaziDetails 
  | IChingDetails 
  | DailyDetails 
  | AstrologyDetails
  | { type: 'face_reading' | 'palm_reading'; text: string; imageType?: string; imageUrl?: string; readingType?: string; question?: string; echo?: string; messages: Message[] }
  | { type: 'shadow_work'; text: string; issue?: string; echo?: string; messages: Message[] }
  | { type: 'synastry'; text: string; partner?: any; question?: string; echo?: string; messages: Message[] }
  | { type: 'subconscious'; text: string; content?: string; echo?: string; messages: Message[] }
  | { type: 'time'; text: string; question?: string; echo?: string; messages: Message[] }
  | { type: 'mirror'; text: string; echo?: string; messages: Message[] }
  | { type: 'collective_mirror'; text: string; question?: string; echo?: string; messages: Message[] }
  | { type: 'unified'; text: string; bazi?: any; astrology?: any; tarot?: any; echo?: string; messages: Message[] }
  | GenericDetails;

export type JourneyStatusTag = 'verified' | 'in_progress' | 'cautious' | 'none';

export interface JourneyEntry {
  id: string;
  date: string;
  type: DivinationType;
  title: string;
  summary: string;
  userNotes?: string;
  statusTag?: JourneyStatusTag;
  customTitle?: string;
  details?: JourneyDetails;
}


// --- App Navigation & Store Types ---

export interface DivinationHandoff {
  system?: string;
  modeId?: string;
  question?: string;
  context?: string;
  autoTrigger?: boolean;
  prefillQuestion?: string;
  soulLabTab?: 'shadow' | 'subconscious';
}
