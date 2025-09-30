
'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense } from 'react';
import ClickableCoin from '@/components/ClickableCoin';
import EnergyBar from '@/components/EnergyBar';
import { useRouter, useSearchParams } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { initialMainTasks, initialLeagueTasks } from '@/data/tasks';
import { checkAndNotifyTaskCompletion } from '@/lib/taskUtils';
import type { Skin } from '@/types/skins';
import { initialSkins, defaultSkin } from '@/data/skins';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase';
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
  increment,
  collection,
  query,
  where,
  getDocs,
  DocumentSnapshot,
  DocumentData
} from 'firebase/firestore';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import AppLayout from '@/components/AppLayout';
import { ListChecks, ShoppingCart, Coins } from 'lucide-react';
import type { UserGameState } from '@/types/game';
import ShopSheet from '@/components/game/ShopSheet';
import TasksSheet from '@/components/game/TasksSheet';
import { useInitDataRaw } from '@telegram-apps/sdk-react';

// --- Game Balance Constants ---
const INITIAL_SCORE = 0;
const INITIAL_CLICK_POWER = 1;
const MAX_ENERGY = 500

const SAVE_INACTIVITY_DELAY = 3000; // 3 seconds

function HomePageInternal() {
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { currentUser, loading: authLoading } = useAuth();
  const [isGameDataLoading, setIsGameDataLoading] = useState(true);
  const gameDataLoadedRef = useRef(false);
  const coinRef = useRef<any>(null);

  const [gameState, setGameState] = useState<UserGameState | null>(null);
  const [displayScore, setDisplayScore] = useState(INITIAL_SCORE);
  const [vp, setVp] = useState<string | 'ok'>('ok');

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasUnsavedChanges = useRef(false);

  // store the actual Firestore doc id we loaded (could be "tg_123" or "123")
  const userDocIdRef = useRef<string | null>(null);

  const windowParam = searchParams?.get('window') ?? null;
  const isShopOpen = windowParam === 'shop';
  const isTasksOpen = windowParam === 'tasks';

  const allTasksForNotification = useMemo(() => [...initialMainTasks, ...initialLeagueTasks], []);

  // Helper: try multiple ways to find user's document in Firestore
  const findUserDoc = useCallback(async (authUid: string): Promise<{ docSnap: DocumentSnapshot<DocumentData>, docId: string } | null> => {
    // 1) Try exact uid
    try {
      let snap = await getDoc(doc(db, 'users', authUid.toString()));
      if (snap.exists()) return { docSnap: snap, docId: authUid };

      // 2) If uid has prefix 'tg_', try without prefix
      if (authUid.startsWith('tg_')) {
        const alt = authUid.slice(3);
        snap = await getDoc(doc(db, 'users', alt));
        if (snap.exists()) return { docSnap: snap, docId: alt };
      } else {
        // 3) try with 'tg_' prefix
        const alt = `tg_${authUid}`;
        const snap2 = await getDoc(doc(db, 'users', alt));
        if (snap2.exists()) return { docSnap: snap2, docId: alt };
      }

      // 4) Fallback: query by field 'telegramId'
      // Try querying 'telegramId' == authUid or stripped alt
      const possibleIds = [authUid];
      if (authUid.startsWith('tg_')) possibleIds.push(authUid.slice(3)); else possibleIds.push(`tg_${authUid}`);

      for (const id of possibleIds) {
        const q = query(collection(db, 'users'), where('telegramId', '==', id));
        const qSnap = await getDocs(q);
        if (!qSnap.empty) {
          const first = qSnap.docs[0];
          return { docSnap: first, docId: first.id };
        }
      }

      // not found
      return null;
    } catch (err) {
      console.error('findUserDoc error:', err);
      return null;
    }
  }, []);

  const saveGameState = useCallback(async (stateToSave?: UserGameState | null) => {
    const finalState = stateToSave || gameState;
    const docId = userDocIdRef.current;
    if (!docId || !finalState || !hasUnsavedChanges.current) return;

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    try {
      const userDocRef = doc(db, 'users', docId.toString());
      // merge: true to avoid overwriting unrelated fields
      await setDoc(userDocRef, { ...finalState, lastUpdated: serverTimestamp() }, { merge: true });
      hasUnsavedChanges.current = false;
    } catch (error) {
      console.error("Error saving game state:", error);
    }
  }, [gameState]);

  const scheduleSave = useCallback(() => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    hasUnsavedChanges.current = true;
    saveTimerRef.current = setTimeout(() => {
      if (hasUnsavedChanges.current) {
        saveGameState();
      }
    }, SAVE_INACTIVITY_DELAY);
  }, [saveGameState]);

  const loadGameState = useCallback(async (authUid: string) => {
    setIsGameDataLoading(true);
    gameDataLoadedRef.current = false;

    try {
      const found = await findUserDoc(authUid);
      if (!found) {
        // not registered yet → redirect to register
        router.push('/register');
        return;
      }

      userDocIdRef.current = found.docId;
      const data = found.docSnap.data() as Partial<UserGameState> | undefined;

      // normalize missing fields if needed (defensive)
      const normalized: UserGameState = {
        score: Number(data?.score) || 0,
        energy: typeof data?.energy === 'number' ? data.energy : 0,
        uzs_coin_balance: Number(data?.uzs_coin_balance) || 0,
        stats: {
          totalScoreCollected: data?.stats?.totalScoreCollected ?? 0,
          totalClicks: data?.stats?.totalClicks ?? 0,
          timePlayedOnSiteSeconds: data?.stats?.timePlayedOnSiteSeconds ?? 0,
          referralsCount: data?.stats?.referralsCount ?? 0,
          totalReferralBonus: data?.stats?.totalReferralBonus ?? 0,
          gameStartTime: data?.stats?.gameStartTime ?? new Date().toISOString(),
        },
        activeBots: data?.activeBots ?? [],
        premium: {
          expiresAt: data?.premium?.expiresAt ?? null,
          pinnedNftLimit: data?.premium?.pinnedNftLimit ?? 3,
          equippedNftInstanceId: data?.premium?.equippedNftInstanceId ?? null,
        },
        settings: {
          hapticFeedback: data?.settings?.hapticFeedback ?? true,
          language: data?.settings?.language ?? 'ru',
        },
        ownedSkins: Array.isArray(data?.ownedSkins) ? data.ownedSkins : ['classic'],
        selectedSkinId: data?.selectedSkinId ?? 'classic',
        completedUnclaimedTaskTierIds: Array.isArray(data?.completedUnclaimedTaskTierIds) ? data.completedUnclaimedTaskTierIds : [],
        claimedTaskTierIds: Array.isArray(data?.claimedTaskTierIds) ? data.claimedTaskTierIds : [],
      };

      setGameState(normalized);
      setDisplayScore(normalized.score || 0);
    } catch (error) {
      console.error("Error loading game state:", error);
      router.push('/register');
    } finally {
      setIsGameDataLoading(false);
      gameDataLoadedRef.current = true;
    }
  }, [findUserDoc, router]);

  useEffect(() => {
    if (authLoading) return;
  
    if (!currentUser?.uid) {
      // если вообще нет авторизации
      router.push('/register');
      gameDataLoadedRef.current = false;
      return;
    }
  
    // если уже есть user → просто грузим игру
    if (currentUser?.uid && !gameDataLoadedRef.current) {
      loadGameState(currentUser.uid);
    }
  }, [currentUser, authLoading, router, loadGameState]);  

  useEffect(() => {
    if (gameState) {
      scheduleSave();
    }
  }, [gameState, scheduleSave]);

  useEffect(() => {
    if (!gameState) return;
    let animationId = 0;
    const animateScore = () => {
      const diff = gameState.score - displayScore;
      if (Math.abs(diff) > 1) {
        const step = Math.max(1, diff / 15);
        setDisplayScore(prev => {
          const nextScore = prev + step;
          return nextScore >= gameState.score ? gameState.score : nextScore;
        });
        animationId = requestAnimationFrame(animateScore);
      } else {
        setDisplayScore(gameState.score);
      }
    };
    if (displayScore !== gameState.score) {
      animationId = requestAnimationFrame(animateScore);
    }
    return () => cancelAnimationFrame(animationId);
  }, [gameState?.score, displayScore]);

  const handleNavigation = useCallback(async (path: string) => {
    await saveGameState();
    router.push(path);
  }, [router, saveGameState]);

  useEffect(() => {
    if (currentUser?.uid && gameState && !isGameDataLoading) {
      const getFullProgressForCheck = () => ({
        userScore: gameState.score,
        totalScoreCollected: gameState.stats.totalScoreCollected,
        ownedSkins_length: gameState.ownedSkins.length,
      });

      const { newCompletedUnclaimedTierIds, newRewardsWereAdded } = checkAndNotifyTaskCompletion(
        getFullProgressForCheck(),
        allTasksForNotification,
        gameState.claimedTaskTierIds,
        gameState.completedUnclaimedTaskTierIds,
        toast,
        false,
        () => saveGameState(gameState),
        handleNavigation
      );

      if (newRewardsWereAdded) {
        setGameState(prev => prev ? { ...prev, completedUnclaimedTaskTierIds: newCompletedUnclaimedTierIds } : null);
      }
    }
  }, [gameState?.score, gameState?.stats.totalScoreCollected, gameState?.ownedSkins, currentUser?.uid, isGameDataLoading, allTasksForNotification, toast, saveGameState, handleNavigation, gameState]);

  const handleCoinClick = (x: number, y: number) => {
    if (!currentUser?.uid || isGameDataLoading || !gameState) return;

    setGameState(prev => {
      if (!prev) return null;
      const newEnergy = Math.max(0, prev.energy - 1); // минус 1 за клик, но не меньше 0
      return {
        ...prev,
        score: prev.score + INITIAL_CLICK_POWER,
        energy: newEnergy,
        stats: {
          ...prev.stats,
          totalScoreCollected: prev.stats.totalScoreCollected + INITIAL_CLICK_POWER,
          totalClicks: prev.stats.totalClicks + 1,
        }
      };
    });

    scheduleSave();

    const particlesContainer = document.getElementById('particle-container');
    const p = document.createElement("div");
    p.className = "particle";
    p.textContent = `+${INITIAL_CLICK_POWER}`;
    if (particlesContainer) {
      particlesContainer.appendChild(p);
    } else {
      document.body.appendChild(p);
    }

    p.style.left = x + "px";
    p.style.top = y + "px";

    let life = 0;
    const interval = setInterval(() => {
      life++;
      p.style.top = `${y - life * 2.5}px`;
      p.style.opacity = `${1 - life / 40}`;
      p.style.transform = `translate(-50%, -50%) scale(${1 + life / 60})`;
      if (life > 40) {
        clearInterval(interval);
        p.remove();
      }
    }, 16);
  };

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges.current) {
        // synchronous save attempt — try best-effort
        // note: Firestore doesn't guarantee sync save here; this is best-effort
        void saveGameState();
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, [saveGameState]);

  const handleUpdateGameState = (newPartialState: Partial<UserGameState>) => {
    setGameState(prev => prev ? { ...prev, ...newPartialState } : null);
    hasUnsavedChanges.current = true;
    scheduleSave();
  };

  const isLoading = authLoading || isGameDataLoading;

  if (isLoading || !gameState) {
    return (
      <AppLayout activeItem="/" contentClassName="flex flex-col">
        <div className="flex flex-col items-center justify-center py-4">
          <Skeleton className="h-10 w-48" />
        </div>
        <div className="relative flex-grow flex flex-col items-center justify-center gap-4 pb-12">
          <div className="w-64 h-64 md:w-72 md:h-72">
            <Skeleton className="w-full h-full rounded-full" />
          </div>
        </div>
        <div className="w-full max-w-md mx-auto flex items-center gap-4 mt-auto">
          <div className="flex-grow space-y-2">
            <div className="flex justify-between">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-4 w-24" />
            </div>
            <Skeleton className="h-4 w-full" />
          </div>
          <Skeleton className="w-12 h-12 rounded-full flex-shrink-0" />
          <Skeleton className="w-12 h-12 rounded-full flex-shrink-0" />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout
      activeItem="/"
      contentClassName="flex flex-col overflow-hidden"
      saveGame={saveGameState}
    >
      <div id="particle-container" className="absolute inset-0 pointer-events-none z-50" />
      <div className="flex flex-col items-center justify-center py-4">
        <span className="text-3xl font-bold text-primary tracking-tighter">{Math.round(displayScore).toLocaleString()}</span>
      </div>

      <div className="relative flex-grow flex flex-col items-center justify-center gap-4 pb-12">
        <div className="w-64 h-64 md:w-72 md:h-72 z-10">
          <ClickableCoin
            ref={coinRef}
            disabled={false}
            isBoostActive={false}
            onClick={handleCoinClick}
          />
        </div>
      </div>

      <div className="w-full max-w-md mx-auto flex items-center gap-4 mt-auto">
        <div className="flex-grow"><EnergyBar currentEnergy={gameState?.energy} maxEnergy={MAX_ENERGY} /></div>
        <Button size="icon" className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-full w-12 h-12 flex-shrink-0" onClick={() => router.push('/?window=shop', { scroll: false })} aria-label="Открыть магазин">
          <ShoppingCart className="h-6 w-6" />
        </Button>
        <Button size="icon" className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-full w-12 h-12 flex-shrink-0" onClick={() => router.push('/?window=tasks', { scroll: false })} aria-label="Открыть задания">
          <ListChecks className="h-6 w-6" />
        </Button>
      </div>

      <ShopSheet
        isOpen={isShopOpen}
        onClose={() => router.back()}
        gameState={gameState}
        updateGameState={handleUpdateGameState}
      />
      <TasksSheet
        isOpen={isTasksOpen}
        onClose={() => router.back()}
      />
    </AppLayout>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<AppLayout activeItem="/"><div className="w-full h-full flex items-center justify-center"><Coins className="w-16 h-16 text-primary animate-spin" /></div></AppLayout>}>
      <HomePageInternal />
    </Suspense>
  );
}

