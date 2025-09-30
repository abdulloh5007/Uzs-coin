
import type { Timestamp } from 'firebase/firestore';
import type { ActiveBot } from './bots';

export interface UserStats {
  totalScoreCollected: number;
  totalClicks: number;
  timePlayedOnSiteSeconds: number;
  referralsCount: number;
  totalReferralBonus: number;
  gameStartTime?: string;
}

export interface PremiumStatus {
  expiresAt: Timestamp | null;
  pinnedNftLimit: number;
  equippedNftInstanceId: string | null;
  activeBotLimit: number;
}

export interface UserSettings {
  hapticFeedback: boolean;
  language: 'ru' | 'en' | 'uz';
}

export interface UserGameState {
  // Core game state
  score: number;
  
  // Grouped data
  stats: UserStats;
  activeBots: ActiveBot[];
  premium: PremiumStatus;
  settings: UserSettings;

  // Other fields
  ownedSkins: string[];
  selectedSkinId: string;
  completedUnclaimedTaskTierIds: string[];
  claimedTaskTierIds: string[];
  referralCode?: string;
  referredBy?: string;
  referredUsers?: Array<{ uid: string; nickname: string }>;

  // System field
  lastUpdated?: any;
}
