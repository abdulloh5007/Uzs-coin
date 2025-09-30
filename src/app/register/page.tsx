
'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Coins, Loader2 } from 'lucide-react';
import type { UserGameState } from '@/types/game';
import { useToast } from '@/hooks/use-toast';
import { initHapticFeedback, useInitDataRaw } from '@telegram-apps/sdk-react';

const DEFAULT_PIN_LIMIT = 3;
const DEFAULT_BOT_LIMIT = 1;

export default function RegisterPage() {
  const { currentUser, loading: authLoading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const initData = useInitDataRaw();
  const haptic = initHapticFeedback();

  const [nickname, setNickname] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);

  // Предзаполняем ник из Telegram
  useEffect(() => {
    if (initData?.result) {
      const firstName = initData.result?.user?.firstName || '';
      const lastName = initData.result?.user?.lastName || '';
      setNickname(`${firstName} ${lastName}`.trim());
    }
    setLoading(authLoading);
  }, [initData, authLoading]);

  // Если юзер уже есть в Firestore — отправляем на главную
  useEffect(() => {
    const checkExistingUser = async () => {
      if (currentUser) {
        const uid = `tg_${initData.result?.user?.id}`
        const userDocRef = doc(db, 'users', uid);
        const userDoc = await getDoc(userDocRef);
        if (userDoc.exists()) {
          router.push('/');
        }
      }
    };
    checkExistingUser();
  }, [currentUser, router]);

  const handleRegistration = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!initData.result?.user?.id || !nickname.trim()) {
      toast({
        variant: 'destructive',
        title: 'Ошибка',
        description: 'Не удалось получить все данные для регистрации.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const uid = `tg_${initData.result?.user?.id}`
      const userDocRef = doc(db, 'users', uid);
      const existingUser = await getDoc(userDocRef);

      if (existingUser.exists()) {
        // 🔒 Уже зарегистрирован — отправляем на главную
        router.push('/');
        return;
      }

      const newReferralCode = Math.random().toString(36).substring(2, 8).toUpperCase();

      const newUserInitialData: Omit<UserGameState, 'lastUpdated'> = {
        telegramId: `tg_${initData.result?.user?.id}`,
        nickname: nickname.trim(),
        username: initData.result.user.username || '',
        username_lowercase: initData.result.user.username
          ? `@${initData.result.user.username.toLowerCase()}`
          : '',
        photoURL: initData.result.user.photoUrl || null,
        avatarURL: initData.result.user.photoUrl || null,
        role: 'player',
        score: 0,
        energy: 500,
        uzs_coin_balance: 0.0,
        stats: {
          totalScoreCollected: 0,
          totalClicks: 0,
          timePlayedOnSiteSeconds: 0, 
          referralsCount: 0,
          totalReferralBonus: 0,
          gameStartTime: new Date().toISOString(),
        },
        premium: {
          expiresAt: null,
          pinnedNftLimit: DEFAULT_PIN_LIMIT,
          equippedNftInstanceId: null,
          activeBotLimit: DEFAULT_BOT_LIMIT,
        },
        settings: {
          hapticFeedback: true,
          language: 'ru',
        },
        ownedSkins: ['classic'],
        selectedSkinId: 'classic',
        completedUnclaimedTaskTierIds: [],
        claimedTaskTierIds: [],
        referredUsers: [],
        referralCode: newReferralCode,
      };

      await setDoc(userDocRef, {
        ...newUserInitialData,
        lastUpdated: serverTimestamp(),
      });

      router.push('/');
    } catch (error) {
      console.error('Registration error:', error);
      toast({
        variant: 'destructive',
        title: 'Ошибка регистрации',
        description: 'Пожалуйста, попробуйте снова.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col min-h-screen items-center justify-center bg-gradient-to-br from-background to-indigo-900/50">
        <Coins className="w-16 h-16 animate-spin text-primary" />
        <p className="mt-4 text-lg text-foreground">Подготовка к регистрации...</p>
      </div>
    );
  }

  if (!initData?.result) {
    // Без Telegram — редирект на welcome
    router.push('/welcome');
    return null;
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-background to-indigo-900/50 p-4">
      <Card className="w-full max-w-md bg-card/80 border-border/50 shadow-xl text-left">
        <CardHeader>
          <CardTitle className="text-2xl font-bold text-foreground">Добро пожаловать!</CardTitle>
          <CardDescription className="text-muted-foreground">
            Выберите ваш игровой никнейм.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleRegistration} className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="nickname">Никнейм</Label>
              <Input
                id="nickname"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                required
                maxLength={25}
              />
            </div>
            <Button
              onClick={() => haptic.impactOccurred('light')}
              type="submit"
              className="w-full"
              disabled={isSubmitting || !nickname.trim()}
            >
              {isSubmitting ? <Loader2 className="animate-spin" /> : 'Начать играть'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
