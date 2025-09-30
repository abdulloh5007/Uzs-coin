
'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import useSWR from 'swr';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import { doc, getDoc, runTransaction, increment, Timestamp, collection, getDocs, writeBatch, arrayUnion, arrayRemove } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { addDays, isBefore } from 'date-fns';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { Gift, Coins, Bot, Sparkles, Loader2, Info } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { format, intervalToDuration } from 'date-fns';
import { ru } from 'date-fns/locale';
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { BotConfig, ActiveBot } from '@/types/bots';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';
import pako from 'pako';
import Lottie from 'lottie-react';
import useUserProfile from '@/hooks/use-user-profile';
import { initHapticFeedback } from '@telegram-apps/sdk-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";


const fetchAllBots = async (): Promise<BotConfig[]> => {
    const botsCollectionRef = collection(db, 'bots');
    const botsSnap = await getDocs(botsCollectionRef);
    if (botsSnap.empty) return [];
    const fetchedBots = botsSnap.docs.map(d => ({ id: d.id, ...d.data() } as BotConfig));
    fetchedBots.sort((a, b) => a.productionPerDay - b.productionPerDay);
    return fetchedBots;
};


const TgsPlayer: React.FC<{ dataUrl: string | null; className?: string }> = ({ dataUrl, className }) => {
    const [animationData, setAnimationData] = useState<object | null>(null);
    useEffect(() => {
        if (dataUrl && (dataUrl.startsWith('data:application/gzip;base64,') || dataUrl.startsWith('data:application/octet-stream;base64,'))) {
            try {
                const base64Data = dataUrl.split(',')[1];
                const compressedData = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
                const decompressedData = pako.inflate(compressedData, { to: 'string' });
                setAnimationData(JSON.parse(decompressedData));
            } catch (error) { setAnimationData(null); }
        } else {
            setAnimationData(null);
        }
    }, [dataUrl]);
    if (!animationData) return <Bot className="w-8 h-8 text-primary"/>;
    return <div className={cn("w-12 h-12", className)}><Lottie animationData={animationData} loop={true} /></div>
};

const formatDuration = (duration: Duration) => {
    const parts: string[] = [];
    if (duration.days) parts.push(`${duration.days}д`);
    if (duration.hours) parts.push(`${duration.hours}ч`);
    if (duration.minutes) parts.push(`${duration.minutes}м`);
    if (parts.length === 0 && duration.seconds) parts.push(`${duration.seconds}с`);
    return parts.join(' ') || '0с';
};


const ActiveBotCard = ({ bot }: { bot: ActiveBot }) => {
    const [timeLeft, setTimeLeft] = useState('...');
    const [newlyMined, setNewlyMined] = useState(0);

    useEffect(() => {
        const interval = setInterval(() => {
            const now = new Date();
            const expires = bot.expiresAt.toDate();
            if (isBefore(now, expires)) {
                setTimeLeft(formatDuration(intervalToDuration({ start: now, end: expires })));
                const lastCollected = bot.lastCollectedAt.toDate();
                const hoursPassed = (now.getTime() - lastCollected.getTime()) / (1000 * 3600);
                const ratePerHour = bot.productionPerDay / 24;
                setNewlyMined(Math.max(0, hoursPassed * ratePerHour));
            } else {
                setTimeLeft('Срок истек');
                const lastCollected = bot.lastCollectedAt.toDate();
                const hoursPassed = (expires.getTime() - lastCollected.getTime()) / (1000 * 3600);
                const ratePerHour = bot.productionPerDay / 24;
                setNewlyMined(Math.max(0, hoursPassed * ratePerHour));
                clearInterval(interval);
            }
        }, 1000);
        return () => clearInterval(interval);
    }, [bot]);

    const totalToCollect = bot.accumulatedCoins + newlyMined;

    return (
        <Card className="bg-gradient-to-tr from-purple-500/20 to-primary/20 border-primary/50 text-left">
            <CardHeader>
                <CardTitle className="text-xl flex items-center gap-2">
                     <TgsPlayer dataUrl={bot.animationUrl} /> Активный майнер: {bot.name}
                </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4 text-center">
                    <div>
                        <p className="text-sm text-muted-foreground">Осталось добыть</p>
                        <p className="text-2xl font-bold text-primary">{Math.max(0, bot.totalExpected - (bot.totalCollected + totalToCollect)).toLocaleString(undefined, { maximumFractionDigits: 0 })}</p>
                    </div>
                    <div>
                        <p className="text-sm text-muted-foreground">Осталось времени</p>
                        <p className="text-2xl font-bold text-foreground">{timeLeft}</p>
                    </div>
                </div>
                <Card className='bg-input/80 p-3'>
                    <div className='flex justify-between items-center'>
                        <div>
                            <p className="text-sm text-muted-foreground">Готово к сбору</p>
                            <p className="text-lg font-bold text-primary">{Math.floor(totalToCollect).toLocaleString()}</p>
                        </div>
                    </div>
                </Card>
            </CardContent>
        </Card>
    )
}

export default function BotsContent() {
    const { currentUser } = useAuth();
    const { toast } = useToast();
    const [isSubmitting, setIsSubmitting] = useState(false);
    
    const { profile: userProfile, isLoading: isUserLoading, mutate: mutateUser } = useUserProfile(currentUser?.uid);
    const { data: allBots, isLoading: areBotsLoading } = useSWR('allBots', fetchAllBots);
    
    const { data: miningAnimation } = useSWR('miningAnimation', async () => {
        const docRef = doc(db, 'settings', 'miningAnimation');
        const docSnap = await getDoc(docRef);
        return docSnap.exists() ? docSnap.data().url : null;
    });
    
    const [botDurationTab, setBotDurationTab] = useState<'5' | '1'>('5');

    const handleCollect = async () => {
        if (!currentUser || isSubmitting || !userProfile || !userProfile.activeBots.length) return;

        // Calculate total collectable amount first
        let totalToCollectFromAllBots = 0;
        const nowForCalc = new Date();
        for (const bot of userProfile.activeBots) {
            const expires = bot.expiresAt.toDate();
            const lastCollected = bot.lastCollectedAt.toDate();
            const collectionEndTime = isBefore(nowForCalc, expires) ? nowForCalc : expires;
            const hoursPassed = (collectionEndTime.getTime() - lastCollected.getTime()) / (1000 * 3600);
            const ratePerHour = bot.productionPerDay / 24;
            const newlyMined = Math.max(0, hoursPassed * ratePerHour);
            totalToCollectFromAllBots += (bot.accumulatedCoins + newlyMined);
        }
        
        if (Math.floor(totalToCollectFromAllBots) < 1) {
            initHapticFeedback().notificationOccurred('warning')
            toast({ title: "Пока нечего собирать", description: "Майнеры еще не успели ничего заработать." });
            return;
        }

        setIsSubmitting(true);
        try {
            const userDocRef = doc(db, 'users', currentUser.uid);

            await runTransaction(db, async (transaction) => {
                const userDoc = await transaction.get(userDocRef);
                if (!userDoc.exists()) throw new Error("User not found");
                
                const currentBots = (userDoc.data()?.activeBots || []) as ActiveBot[];
                if (currentBots.length === 0) return;
                
                let totalCollectedFromAllBotsTx = 0;
                const now = new Date();
                const updatedBots: ActiveBot[] = [];
                const expiredBotsForRemoval: ActiveBot[] = [];

                for (const bot of currentBots) {
                    const expires = bot.expiresAt.toDate();
                    const lastCollected = bot.lastCollectedAt.toDate();
                    const ratePerHour = bot.productionPerDay / 24;

                    const collectionEndTime = isBefore(now, expires) ? now : expires;
                    const hoursPassed = (collectionEndTime.getTime() - lastCollected.getTime()) / (1000 * 3600);
                    const newlyMined = Math.max(0, hoursPassed * ratePerHour);
                    const totalToCollect = bot.accumulatedCoins + newlyMined;
                    const roundedTotalToCollect = Math.floor(totalToCollect);

                    if(roundedTotalToCollect > 0) {
                        totalCollectedFromAllBotsTx += roundedTotalToCollect;
                    }

                    if (isBefore(now, expires)) {
                        updatedBots.push({
                            ...bot,
                            accumulatedCoins: totalToCollect - roundedTotalToCollect, // Keep the remainder
                            lastCollectedAt: Timestamp.now(),
                            totalCollected: bot.totalCollected + roundedTotalToCollect
                        });
                    } else {
                         expiredBotsForRemoval.push(bot);
                    }
                }
                
                if (totalCollectedFromAllBotsTx < 1) {
                    return;
                }

                const finalBotsArray = currentBots
                    .filter(bot => !expiredBotsForRemoval.some(expired => expired.id === bot.id)) // Remove expired
                    .map(bot => { // Update collected amount on still active bots
                        const updatedVersion = updatedBots.find(ub => ub.id === bot.id);
                        return updatedVersion ? updatedVersion : bot;
                    });
                
                transaction.update(userDocRef, {
                    score: increment(totalCollectedFromAllBotsTx),
                    totalScoreCollected: increment(totalCollectedFromAllBotsTx),
                    activeBots: finalBotsArray,
                });
            });

            initHapticFeedback().notificationOccurred('success');
            toast({ title: 'Успешно!', description: `Вы собрали монеты.` });
            mutateUser();

        } catch (error) {
            initHapticFeedback().notificationOccurred('error');
            toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось собрать монеты.' });
            mutateUser();
        } finally {
            setIsSubmitting(false);
        }
    };
    
    const getBotPrice = (botConfig: BotConfig, duration: '1' | '5'): { totalPrice: number } => {
        const basePricePerDay = botConfig.pricePerDayUzsCoin;
        const durationDays = duration === '1' ? 1 : 5;
        
        let totalPrice = basePricePerDay * durationDays;
        if (durationDays === 5 && botConfig.discountPercent) {
            totalPrice *= (1 - botConfig.discountPercent / 100);
        }
        
        return { totalPrice: Math.round(totalPrice) };
    };

    const handleBuyBot = async (botConfig: BotConfig) => {
        if (!currentUser || isSubmitting || !userProfile) return;
        
        const botLimit = userProfile.premium?.activeBotLimit || 1;

        if (userProfile.activeBots.length >= botLimit) {
            toast({ variant: 'destructive', title: 'Достигнут лимит', description: `Вы можете иметь не более ${botLimit} активных майнеров. Улучшите свой статус с Premium.` });
            return;
        }


        const durationDays = botDurationTab === '1' ? 1 : 5;
        const { totalPrice } = getBotPrice(botConfig, botDurationTab);

        if (userProfile.uzs_coin_balance < totalPrice) {
            initHapticFeedback().notificationOccurred('warning');
            toast({ variant: 'destructive', title: 'Недостаточно UZS-COIN', description: 'Пополните баланс или продайте что-нибудь на аукционе.' });
            return;
        }

        setIsSubmitting(true);
        try {
            const userDocRef = doc(db, 'users', currentUser.uid);
            await runTransaction(db, async (transaction) => {
                const userDoc = await transaction.get(userDocRef);
                if (!userDoc.exists() || (userDoc.data().uzs_coin_balance || 0) < totalPrice) {
                    initHapticFeedback().notificationOccurred('warning');
                    throw new Error("Недостаточно UZS-COIN.");
                }
                
                const now = Timestamp.now();
                const newBot: ActiveBot = {
                    id: botConfig.id!,
                    name: botConfig.name,
                    productionPerDay: botConfig.productionPerDay,
                    animationUrl: botConfig.animationUrl,
                    startedAt: now,
                    expiresAt: Timestamp.fromDate(addDays(now.toDate(), durationDays)),
                    lastCollectedAt: now,
                    accumulatedCoins: 0,
                    totalCollected: 0,
                    totalExpected: botConfig.productionPerDay * durationDays,
                };

                transaction.update(userDocRef, {
                    uzs_coin_balance: increment(-totalPrice),
                    activeBots: arrayUnion(newBot)
                });
            });

            initHapticFeedback().notificationOccurred('success');
            toast({ title: 'Бот куплен!', description: `Бот "${botConfig.name}" активирован на ${durationDays} дней.` });
            mutateUser();
        } catch (error: any) {
            initHapticFeedback().notificationOccurred('error');
            toast({ variant: 'destructive', title: 'Ошибка покупки', description: error.message || 'Не удалось купить бота.' });
        } finally {
            setIsSubmitting(false);
        }
    };

    const renderBotCard = (botConfig: BotConfig) => {
        if (!userProfile) return null;
        const { totalPrice } = getBotPrice(botConfig, botDurationTab);
        const pricePerDay = totalPrice / (botDurationTab === '1' ? 1 : 5);
        const purchaseDisabled = isSubmitting || userProfile.uzs_coin_balance < totalPrice;

        return (
             <Card key={botConfig.id} className="bg-card/80 text-left overflow-hidden">
                <CardHeader>
                    <div className="flex items-center gap-3">
                        <div className="p-1 bg-primary/20 rounded-full">
                           <TgsPlayer dataUrl={botConfig.animationUrl} />
                        </div>
                        <div>
                            <CardTitle className="text-xl">{botConfig.name}</CardTitle>
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className='text-center bg-input/50 p-3 rounded-lg'>
                        <p className='text-sm text-muted-foreground'>Добыча в день (монеты)</p>
                        <p className='text-2xl font-bold text-primary'>{Math.floor(botConfig.productionPerDay).toLocaleString()}</p>
                    </div>
                    
                    <div className="text-center">
                        <p className="text-lg font-semibold flex items-center justify-center gap-1.5">
                           <Coins className="w-5 h-5 text-yellow-400"/> {totalPrice.toLocaleString()} UZS-COIN
                        </p>
                         {botDurationTab === '5' && botConfig.discountPercent > 0 && (
                           <p className="text-xs text-green-500 font-medium">
                               {pricePerDay.toLocaleString(undefined, { maximumFractionDigits: 0 })} UZS-COIN / день
                            </p>
                        )}
                    </div>
                    
                    <Button 
                        className="w-full" 
                        onClick={() => handleBuyBot(botConfig)}
                        disabled={purchaseDisabled}
                    >
                        {isSubmitting ? <Loader2 className="animate-spin" /> : 'Купить'}
                    </Button>
                </CardContent>
            </Card>
        );
    };

    const isLoading = isUserLoading || areBotsLoading;
    
    return (
        <div className="max-w-2xl mx-auto space-y-8 pb-16">
            <Tabs defaultValue="shop" className="w-full">
                <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger onClick={() => initHapticFeedback().impactOccurred('light')} value="shop">Магазин</TabsTrigger>
                    <TabsTrigger onClick={() => initHapticFeedback().impactOccurred('light')} value="mining">Майнинг</TabsTrigger>
                </TabsList>
                <TabsContent value="mining" className="mt-6">
                    {isLoading ? (
                        <Skeleton className="h-48 w-full" />
                    ) : userProfile && userProfile.activeBots.length > 0 ? (
                        <motion.div
                            className="space-y-4"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                        >
                            {userProfile.activeBots.map(bot => <ActiveBotCard key={bot.id} bot={bot} />)}
    
                            <Button onClick={handleCollect} disabled={isSubmitting} className="w-full">
                               {isSubmitting ? <Loader2 className="animate-spin" /> : 'Собрать со всех'}
                            </Button>
                        </motion.div>
                    ) : (
                         <div className="text-center py-10 text-muted-foreground">
                            <TgsPlayer dataUrl={miningAnimation} className="mx-auto w-24 h-24 mb-4" />
                            <h3 className="font-semibold text-lg text-foreground">Нет активных майнеров</h3>
                            <p className="text-sm">Перейдите в магазин, чтобы нанять своего первого майнера и начать пассивный доход.</p>
                        </div>
                    )}
                </TabsContent>
                <TabsContent value="shop" className="mt-6">
                     <RadioGroup value={botDurationTab} onValueChange={(v) => {setBotDurationTab(v as '1' | '5'); initHapticFeedback().impactOccurred('rigid')}} className="space-y-2 mb-6">
                        <Label htmlFor="bot-duration-5" className="flex items-center justify-between p-4 rounded-lg border-2 border-muted bg-card/80 cursor-pointer peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary">
                            <div className="flex items-center justify-start gap-4">
                                <RadioGroupItem value="5" id="bot-duration-5" />
                                <p className="font-semibold">5 дней</p>
                            </div>
                            {allBots && allBots[0]?.discountPercent > 0 && <Badge variant="destructive">-{allBots[0].discountPercent}%</Badge>}
                        </Label>
                        <Label htmlFor="bot-duration-1" className="flex items-center justify-start p-4 rounded-lg border-2 border-muted bg-card/80 cursor-pointer peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary">
                            <div className="flex items-center justify-start gap-4">
                                <RadioGroupItem value="1" id="bot-duration-1" />
                                <p className="font-semibold">1 день</p>
                            </div>
                        </Label>
                    </RadioGroup>
                    
                    <div className="space-y-4">
                        {areBotsLoading ? (
                            <div className="space-y-4">
                                <Skeleton className="h-64 w-full" />
                                <Skeleton className="h-64 w-full" />
                            </div>
                        ) : (
                            allBots?.map(bot => renderBotCard(bot))
                        )}
                    </div>
                </TabsContent>
            </Tabs>
        </div>
    );
}
