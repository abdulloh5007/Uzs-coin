
'use client';

import useSWR from 'swr';
import { doc, getDoc, Timestamp, collection, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { UserGameState, UserStats, PremiumStatus, UserSettings } from '@/types/game';
import type { ActiveBot } from '@/types/bots';


const DEFAULT_PIN_LIMIT = 3;
const DEFAULT_BOT_LIMIT = 1;

export interface ProfileData {
  uid: string;
  score: number;
  uzs_coin_balance: number;
  stats: UserStats;
  activeBots: ActiveBot[];
  premium: PremiumStatus;
  settings: UserSettings;
  
  nickname: string;
  username?: string;
  photoURL: string | null;
  avatarURL: string | null;
  aboutMe?: string;
  isVerified?: boolean;
  role: 'owner' | 'player';
  cart: string[]; // Array of listing IDs
}

const fetcher = async ([, userId]: [string, string]): Promise<ProfileData | null> => {
  if (!userId) return null;
  const userDocRef = doc(db, 'users', userId);
  const docSnap = await getDoc(userDocRef);

  if (docSnap.exists()) {
    const data = docSnap.data();
    return {
      uid: userId,
      score: data.score || 0,
      uzs_coin_balance: data.uzs_coin_balance || 0,
      
      stats: data.stats || {
        totalScoreCollected: data.totalScoreCollected || data.score || 0,
        totalClicks: data.totalClicks || 0,
        timePlayedOnSiteSeconds: data.timePlayedOnSiteSeconds || 0,
        gameStartTime: data.gameStartTime || null,
        referralsCount: data.referredUsers?.length || 0,
        totalReferralBonus: data.totalReferralBonus || 0,
      },
      activeBots: data.activeBots || [],
      premium: data.premium || {
        expiresAt: null,
        pinnedNftLimit: DEFAULT_PIN_LIMIT,
        equippedNftInstanceId: null,
        activeBotLimit: DEFAULT_BOT_LIMIT,
      },
       settings: data.settings || {
        hapticFeedback: true,
        language: 'ru',
      },
      
      nickname: data.nickname || 'Игрок',
      username: data.username || '',
      photoURL: data.photoURL || null,
      avatarURL: data.avatarURL || null,
      aboutMe: data.aboutMe || '',
      isVerified: data.isVerified || false,
      role: data.role || 'player',
      cart: data.cart || [],
    };
  }
  return null;
};

export default function useUserProfile(userId: string | undefined) {
  const { data, error, isLoading, mutate } = useSWR(userId ? ['userProfile', userId] : null, fetcher);

  return {
    profile: data,
    isLoading,
    isError: error,
    mutate
  };
}
