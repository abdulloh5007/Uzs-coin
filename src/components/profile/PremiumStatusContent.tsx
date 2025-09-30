
'use client';

import React, { useState, useEffect, useCallback } from 'react';
import useSWR from 'swr';
import { useAuth } from '@/context/AuthContext';
import { doc, getDoc, runTransaction, increment, Timestamp, collection, setDoc, addDoc, query, where, getDocs, writeBatch } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { addDays } from 'date-fns';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { Coins, Loader2, Crown, Pin, Bot as BotIcon } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { format } from 'date-fns';
import { ru } from 'date-fns/locale';
import type { PremiumOption } from '@/app/admin/manage-premium/page';
import { cn } from '@/lib/utils';
import pako from 'pako';
import Lottie from 'lottie-react';
import useUserProfile from '@/hooks/use-user-profile';
import { initHapticFeedback } from '@telegram-apps/sdk-react';

type PremiumConfig = {
    options: PremiumOption[],
    animationUrl: string | null
};

const fetchPremiumConfig = async (): Promise<PremiumConfig | null> => {
    const premiumConfigRef = doc(db, 'settings', 'premiumConfig');
    const premiumConfigSnap = await getDoc(premiumConfigRef);
    if (premiumConfigSnap.exists()) {
        return premiumConfigSnap.data() as PremiumConfig;
    }
    return null;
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
    if (!animationData) return <Crown className="w-8 h-8 text-primary" />;
    return <div className={cn("w-12 h-12", className)}><Lottie animationData={animationData} loop={true} /></div>
};

export default function PremiumStatusContent() {
    const { currentUser } = useAuth();
    const { toast } = useToast();
    const [isSubmitting, setIsSubmitting] = useState(false);

    const { profile: userProfile, isLoading: isUserLoading, mutate: mutateUser } = useUserProfile(currentUser?.uid);
    const { data: premiumConfig, isLoading: isConfigLoading } = useSWR('premiumConfig', fetchPremiumConfig);

    const [selectedPremiumOption, setSelectedPremiumOption] = useState<PremiumOption | null>(null);

    useEffect(() => {
        if (premiumConfig && !selectedPremiumOption) {
            const options = premiumConfig.options || [];
            setSelectedPremiumOption(options.find(o => o.id === 'month') || options[0] || null);
        }
    }, [premiumConfig, selectedPremiumOption]);

    const handleBuyPremium = async () => {
        if (!currentUser || isSubmitting || !selectedPremiumOption || !userProfile) return;

        const option = selectedPremiumOption;

        if (userProfile.uzs_coin_balance < option.price) {
            toast({ variant: 'destructive', title: 'Недостаточно UZS-COIN', description: 'Пополните баланс.' });
            initHapticFeedback().notificationOccurred('warning')
            return;
        }

        const isPremiumActive = userProfile.premium.expiresAt && userProfile.premium.expiresAt.toDate() > new Date();
        if (isPremiumActive) return;

        setIsSubmitting(true);
        try {
            const userDocRef = doc(db, 'users', currentUser.uid);
            await runTransaction(db, async (transaction) => {
                const userDoc = await transaction.get(userDocRef);
                if (!userDoc.exists() || (userDoc.data().uzs_coin_balance || 0) < option.price) {
                    initHapticFeedback().notificationOccurred('warning')
                    throw new Error("Недостаточно UZS-COIN.");
                }

                const currentExpiry = userDoc.data().premium?.expiresAt?.toDate() || new Date();
                const startDate = currentExpiry > new Date() ? currentExpiry : new Date();
                const newExpiryDate = addDays(startDate, option.days);
                const newExpiryTimestamp = Timestamp.fromDate(newExpiryDate);

                transaction.update(userDocRef, {
                    uzs_coin_balance: increment(-option.price),
                    'premium.expiresAt': newExpiryTimestamp,
                    'premium.pinnedNftLimit': 6,
                    'premium.activeBotLimit': 3,
                });
            });

            toast({ title: 'Поздравляем!', description: `Premium-статус продлен.` });
            initHapticFeedback().notificationOccurred('success')
            mutateUser();

        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Ошибка', description: error.message || 'Не удалось купить Premium.' });
            initHapticFeedback().notificationOccurred('error')
        } finally {
            setIsSubmitting(false);
        }
    };

    if (isUserLoading || isConfigLoading) {
        return (
            <div className="max-w-2xl mx-auto space-y-4">
                <Skeleton className="mx-auto w-28 h-28 rounded-full" />
                <Skeleton className="h-10 w-48 mx-auto" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-12 w-full mt-4" />
            </div>
        )
    }

    const isPremiumActive = userProfile?.premium?.expiresAt && userProfile.premium.expiresAt.toDate() > new Date();
    const monthOption = premiumConfig?.options.find(o => o.id === 'month');
    const weekOption = premiumConfig?.options.find(o => o.id === 'week');

    return (
        <>
            <div className="max-w-2xl mx-auto space-y-4 pb-16">
                <TgsPlayer dataUrl={premiumConfig?.animationUrl ?? null} className="mx-auto w-28 h-28" />
                <h2 className="text-2xl font-bold text-center">Uzs PREMIUM</h2>

                <RadioGroup value={selectedPremiumOption?.id || ''} onValueChange={(id) => { setSelectedPremiumOption(premiumConfig?.options.find(o => o.id === id) || null); initHapticFeedback().impactOccurred('rigid') }} className="space-y-2">
                    {monthOption && (
                        <Label htmlFor="premium-month" className="flex items-center justify-between p-4 rounded-lg border-2 border-muted bg-card/80 cursor-pointer peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary">
                            <div className="flex items-center justify-start gap-4">
                                <RadioGroupItem value="month" id="premium-month" />
                                <div>
                                    <p className="font-semibold">{monthOption.label}</p>
                                    <p className="text-xs text-muted-foreground">{(monthOption.price / (monthOption.days / 7)).toFixed(2)} UZS-COIN/нед.</p>
                                </div>
                            </div>
                            {monthOption.discount && <Badge variant="destructive">-{monthOption.discount}%</Badge>}
                        </Label>
                    )}
                    {weekOption && (
                        <Label htmlFor="premium-week" className="flex items-center justify-start p-4 rounded-lg border-2 border-muted bg-card/80 cursor-pointer peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary">
                            <div className="flex items-center justify-start gap-4">
                                <RadioGroupItem value="week" id="premium-week" />
                                <div>
                                    <p className="font-semibold">{weekOption.label}</p>
                                    <p className="text-xs text-muted-foreground">{weekOption.price.toLocaleString()} UZS-COIN/нед.</p>
                                </div>
                            </div>
                        </Label>
                    )}
                </RadioGroup>

                <div className="text-left pl-2 text-sm font-semibold text-muted-foreground pt-4">ПРЕИМУЩЕСТВА ПОДПИСКИ</div>

                <Card className="bg-card/80 text-left overflow-hidden">
                    <CardContent className="p-4 flex items-start gap-4">
                        <div className="p-2 bg-purple-500/20 rounded-lg mt-1">
                            <Crown className="w-6 h-6 text-purple-400" />
                        </div>
                        <div>
                            <h4 className="font-semibold text-foreground">Значок в профиле</h4>
                            <p className="text-sm text-muted-foreground">Возможность установить NFT или иконку Premium рядом с ником.</p>
                        </div>
                    </CardContent>
                </Card>
                <Card className="bg-card/80 text-left overflow-hidden">
                    <CardContent className="p-4 flex items-start gap-4">
                        <div className="p-2 bg-green-500/20 rounded-lg mt-1">
                            <BotIcon className="w-6 h-6 text-green-400" />
                        </div>
                        <div>
                            <h4 className="font-semibold text-foreground">Лимит майнеров</h4>
                            <p className="text-sm text-muted-foreground">Возможность запускать до 3-х майнеров одновременно.</p>
                        </div>
                    </CardContent>
                </Card>
                <Card className="bg-card/80 text-left overflow-hidden">
                    <CardContent className="p-4 flex items-start gap-4">
                        <div className="p-2 bg-blue-500/20 rounded-lg mt-1">
                            <Pin className="w-6 h-6 text-blue-400" />
                        </div>
                        <div>
                            <h4 className="font-semibold text-foreground">Лимит закреплений</h4>
                            <p className="text-sm text-muted-foreground">Увеличивает лимит закрепленных NFT в коллекции до 6.</p>
                        </div>
                    </CardContent>
                </Card>

            </div>
            <div className="fixed bottom-0 left-0 w-full bg-muted px-4 py-3 border-t border-border">
                <div className="max-w-2xl mx-auto">
                    <Button
                        className="w-full"
                        onClick={handleBuyPremium}
                        disabled={isSubmitting || !selectedPremiumOption || isPremiumActive}
                    >
                        {isSubmitting && <Loader2 className="animate-spin mr-2" />}
                        Купить за <Coins className="w-4 h-4 mx-1.5" /> {selectedPremiumOption?.price.toLocaleString() || '...'} UZS-COIN
                    </Button>

                    {isPremiumActive && userProfile?.premium.expiresAt && (
                        <p className="text-xs text-center text-green-500 pt-2">
                            Активен до: {format(userProfile.premium.expiresAt.toDate(), 'd MMMM yyyy г., HH:mm', { locale: ru })}
                        </p>
                    )}
                </div>
            </div>
        </>
    );
}
