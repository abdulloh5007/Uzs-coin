
'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase';
import { doc, getDoc, collection, writeBatch, serverTimestamp, Timestamp, runTransaction, increment, addDoc, updateDoc } from 'firebase/firestore';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import type { Listing, AuctionSession } from '@/types/market';
import type { UniqueNft, AnimatedAsset, Background, Pattern, NftTransfer } from '@/types/collections';
import AppLayout from '@/components/AppLayout';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { ArrowLeft, Landmark, Tag, Clock, Loader2, Wand2, Sparkles, Film, ImageIcon, Info, Coins, Percent } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { TgsPlayer, PatternRenderer, svgToDataUrl } from '@/components/renderers';
import { addDays, addHours } from 'date-fns';
import useGlobalNftAppearance from '@/hooks/useGlobalNftAppearance';
import useSWR from 'swr';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter, SheetClose, SheetTrigger } from "@/components/ui/sheet";
import Image from 'next/image';

const sellNftSchema = z.object({
    sellType: z.enum(['fixed', 'auction'], { required_error: 'Нужно выбрать тип продажи.' }),
    price: z.string().optional(),
    startPrice: z.string().optional(),
    duration: z.string({ required_error: 'Нужно выбрать длительность.' }).optional(),
    bidIncrementPercent: z.coerce.number().min(1).max(5).optional(),
    enableAntiSnipe: z.boolean().optional(),
    allowOffers: z.boolean().optional(),
    enableBuyNow: z.boolean().optional(),
    buyNowPrice: z.string().optional(),
}).superRefine((data, ctx) => {
    if (data.sellType === 'fixed') {
        if (!data.price || isNaN(parseFloat(data.price)) || parseFloat(data.price) <= 0) {
            ctx.addIssue({ code: 'custom', path: ['price'], message: 'Требуется указать положительную цену.' });
        }
    } else if (data.sellType === 'auction') {
        if (!data.startPrice || isNaN(parseFloat(data.startPrice)) || parseFloat(data.startPrice) <= 0) {
            ctx.addIssue({ code: 'custom', path: ['startPrice'], message: 'Требуется указать положительную стартовую цену.'});
        }
        if (!data.duration) {
             ctx.addIssue({ code: 'custom', path: ['duration'], message: 'Требуется указать длительность.' });
        }
        if (data.enableBuyNow && data.buyNowPrice) {
            if (isNaN(parseFloat(data.buyNowPrice)) || parseFloat(data.buyNowPrice) <= parseFloat(data.startPrice!)) {
                ctx.addIssue({ code: 'custom', path: ['buyNowPrice'], message: 'Цена выкупа должна быть больше стартовой цены.' });
            }
        }
    }
});
type SellNftFormValues = z.infer<typeof sellNftSchema>;

const fetcher = async ([key, id]: [string, string]): Promise<any> => {
    if (!id) return null;
    const docRef = doc(db, key, id);
    const docSnap = await getDoc(docRef);
    return docSnap.exists() ? { id: docSnap.id, ...docSnap.data() } : null;
};

const RarityInfo: React.FC<{ label: string, value: string, icon: React.ElementType, percentage?: number }> = ({ label, value, icon: Icon, percentage }) => (
    <div className="flex justify-between items-center text-sm py-3">
        <div className="flex items-center gap-3 text-muted-foreground">
            <Icon className="w-5 h-5" />
            <span>{label}</span>
        </div>
        <div className="flex items-center gap-2 font-semibold text-foreground">
            <span>{value}</span>
            {percentage != null && (
                 <Popover>
                    <PopoverTrigger asChild>
                        <span className="font-semibold text-blue-400 cursor-pointer rounded-full px-1.5 py-0.5 text-xs bg-blue-400/10">{percentage}%</span>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto max-w-xs text-xs p-2">Этот атрибут есть только у {percentage}% таких NFT.</PopoverContent>
                </Popover>
            )}
        </div>
    </div>
);

const fetchFeeSettings = async (): Promise<{ transferFee: number }> => {
    const docRef = doc(db, 'settings', 'fees');
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
        const data = docSnap.data();
        return { transferFee: data.transferFee || 0 };
    }
    return { transferFee: 0 }; // Default fallback
};


export default function SellNftPage() {
    const { currentUser, loading: authLoading } = useAuth();
    const router = useRouter();
    const params = useParams();
    const searchParams = useSearchParams();
    const { toast } = useToast();
    const instanceId = params.instanceId as string;

    const [isSubmitting, setIsSubmitting] = useState(false);
    
    const { settings: globalNftSettings, isLoading: isSettingsLoading } = useGlobalNftAppearance();
    const { data: feeSettings, isLoading: isLoadingFees } = useSWR('feeSettings', fetchFeeSettings);

    const { data: nft, isLoading: isNftLoading } = useSWR<UniqueNft>(instanceId ? ['uniqueNFTs', instanceId] : null, fetcher);
    const { data: animationAsset, isLoading: isAnimationLoading } = useSWR(nft?.animationAssetId ? ['animated_assets', nft.animationAssetId] : null, fetcher);
    const { data: patternAsset, isLoading: isPatternLoading } = useSWR<Pattern | null>(nft?.patternAssetId ? ['patterns', nft.patternAssetId] : null, fetcher);
    const { data: backgroundAsset, isLoading: isBackgroundLoading } = useSWR<Background | null>(nft?.backgroundAssetId ? ['backgrounds', nft.backgroundAssetId] : null, fetcher);

    const form = useForm<SellNftFormValues>({
        resolver: zodResolver(sellNftSchema),
        defaultValues: { 
            sellType: 'fixed', 
            price: '', 
            startPrice: '', 
            duration: '2d',
            bidIncrementPercent: 3,
            enableAntiSnipe: true,
            allowOffers: false,
            enableBuyNow: false,
            buyNowPrice: '',
        },
    });
    
    const watchedValues = form.watch();

    useEffect(() => {
        const query: Record<string, string> = { id: instanceId };
        if (watchedValues.sellType) query.sellType = watchedValues.sellType;
        
        if (watchedValues.sellType === 'fixed') {
            if (watchedValues.price) query.price = watchedValues.price;
            if (watchedValues.allowOffers) query.allowOffers = String(watchedValues.allowOffers);
        } else {
            if (watchedValues.startPrice) query.startPrice = watchedValues.startPrice;
            if (watchedValues.duration) query.duration = String(watchedValues.duration);
            if (watchedValues.bidIncrementPercent) query.bidIncrementPercent = String(watchedValues.bidIncrementPercent);
            if (watchedValues.enableAntiSnipe) query.enableAntiSnipe = String(watchedValues.enableAntiSnipe);
            if (watchedValues.enableBuyNow) query.enableBuyNow = String(watchedValues.enableBuyNow);
            if (watchedValues.buyNowPrice) query.buyNowPrice = watchedValues.buyNowPrice;
        }

        const newUrl = `${window.location.pathname}?${new URLSearchParams(query).toString()}`;
        window.history.replaceState({ ...window.history.state, as: newUrl, url: newUrl }, '', newUrl);

    }, [watchedValues, instanceId]);

    useEffect(() => {
        const sellType = searchParams.get('sellType') as 'fixed' | 'auction' || 'fixed';
        form.reset({
            sellType,
            price: searchParams.get('price') || '',
            startPrice: searchParams.get('startPrice') || '',
            duration: searchParams.get('duration') || '2d',
            bidIncrementPercent: Number(searchParams.get('bidIncrementPercent')) || 3,
            enableAntiSnipe: searchParams.get('enableAntiSnipe') !== 'false',
            allowOffers: searchParams.get('allowOffers') === 'true',
            enableBuyNow: searchParams.get('enableBuyNow') === 'true',
            buyNowPrice: searchParams.get('buyNowPrice') || '',
        });
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchParams, form.reset]);
    
    
    const checkOwnership = useCallback(async () => {
        if (!currentUser || !instanceId || !nft) return;
        if (nft.ownerId !== currentUser.uid) {
            toast({ variant: "destructive", title: "Ошибка", description: "Вы не владеете этим NFT." });
            router.push('/collections');
        }
    }, [currentUser, instanceId, nft, router, toast]);

    useEffect(() => {
        if (!isNftLoading && nft) {
            checkOwnership();
        } else if (!isNftLoading && !nft) {
             toast({ variant: "destructive", title: "Ошибка", description: "Данные NFT не найдены." });
             router.push('/collections');
        }
    }, [isNftLoading, nft, checkOwnership, router, toast]);
    
    const getEndDateFromDuration = (duration: string): Date => {
        const now = new Date();
        const value = parseInt(duration.slice(0, -1));
        const unit = duration.slice(-1);

        if (unit === 'h') {
            return addHours(now, value);
        } else if (unit === 'd') {
            return addDays(now, value);
        }
        return now; // fallback
    };


    const handleFinalSubmit = async (data: SellNftFormValues) => {
        if (!currentUser || !nft || isSubmitting || !feeSettings) return;

        const listingFee = feeSettings.transferFee || 0;
        
        setIsSubmitting(true);
        try {
             await runTransaction(db, async (transaction) => {
                const listingRef = doc(db, 'market_listings', instanceId);
                const userDocRef = doc(db, 'users', currentUser.uid);
                const ownedNftDocRef = doc(db, 'users', currentUser.uid, 'ownedNfts', instanceId);

                const userDoc = await transaction.get(userDocRef);
                if (!userDoc.exists() || (userDoc.data().uzs_coin_balance || 0) < listingFee) {
                    throw new Error("Недостаточно средств для уплаты комиссии за размещение.");
                }

                transaction.update(userDocRef, { uzs_coin_balance: increment(-listingFee) });
                transaction.delete(ownedNftDocRef);
                if (userDoc.data().premium?.equippedNftInstanceId === instanceId) {
                    transaction.update(userDocRef, { 'premium.equippedNftInstanceId': null });
                }

                const newSessionRef = doc(collection(listingRef, 'auctions'));
                
                let sessionData: Partial<AuctionSession> = {
                    id: newSessionRef.id,
                    auctionHash: newSessionRef.id,
                    status: 'active',
                };
                
                let historyLog: Partial<NftTransfer> = {
                    instanceId,
                    fee: listingFee,
                    currency: 'UZS_COIN',
                    senderId: currentUser.uid,
                    recipientId: null,
                    sentAt: serverTimestamp(),
                };

                if (data.sellType === 'fixed') {
                    const price = parseFloat(data.price!);
                    sessionData = {
                        ...sessionData,
                        type: 'fixed',
                        price,
                        allowOffers: data.allowOffers || false,
                    };
                    historyLog = { ...historyLog, type: 'listed-fixed', price };
                } else { // auction
                    const startPrice = parseFloat(data.startPrice!);
                    sessionData = {
                        ...sessionData,
                        type: 'auction',
                        startPrice,
                        currentPrice: startPrice,
                        endsAt: Timestamp.fromDate(getEndDateFromDuration(data.duration!)),
                        bidIncrementPercent: data.bidIncrementPercent!,
                        enableAntiSnipe: data.enableAntiSnipe!,
                        highestBidder: null,
                        buyNowPrice: (data.enableBuyNow && data.buyNowPrice) ? parseFloat(data.buyNowPrice) : undefined,
                    };
                     historyLog = { ...historyLog, type: 'listed-auction', price: startPrice };
                }

                transaction.set(newSessionRef, sessionData);

                const listingUpdateData = {
                    status: 'active',
                    currentAuctionId: newSessionRef.id,
                    createdAt: serverTimestamp(),
                };
                transaction.update(listingRef, listingUpdateData);
                
                const historyDocRef = doc(collection(listingRef, 'history'));
                transaction.set(historyDocRef, historyLog);

            });

            toast({ title: 'Успешно!', description: `NFT "${nft.name}" выставлен на продажу.` });
            router.push(`/auction/${instanceId}`);

        } catch (error: any) {
            console.error("Error creating listing:", error);
            toast({ variant: "destructive", title: "Ошибка", description: error.message || "Не удалось выставить NFT на продажу." });
            setIsSubmitting(false);
        }
    };
    
    const isLoading = authLoading || isSettingsLoading || isNftLoading || isAnimationLoading || isPatternLoading || isBackgroundLoading || isLoadingFees;
    const viewSettings = globalNftSettings?.auctionDetail;

    if (isLoading || !viewSettings || !nft || !animationAsset) {
        return (
            <AppLayout>
                <div className="max-w-md mx-auto">
                    <Skeleton className="h-9 w-24 mb-4" />
                    <Skeleton className="aspect-square w-full rounded-lg mb-6" />
                    <Skeleton className="h-8 w-3/4 mx-auto mb-2" />
                    <Skeleton className="h-5 w-1/4 mx-auto mb-6" />
                    <Skeleton className="h-48 w-full rounded-lg mb-6" />
                </div>
            </AppLayout>
        );
    }
    
    const renderConfirmationDetails = () => {
        const data = form.getValues();
        const listingFee = feeSettings?.transferFee || 0;

        const details = [
            { icon: Tag, label: "Тип продажи", value: data.sellType === 'fixed' ? 'Фиксированная цена' : 'Аукцион' },
            { icon: Coins, label: data.sellType === 'fixed' ? 'Цена' : 'Стартовая цена', value: `${parseFloat(data.sellType === 'fixed' ? data.price! : data.startPrice!).toLocaleString()} UZS-COIN` },
            ...(data.sellType === 'auction' ? [
                { icon: Clock, label: "Длительность", value: form.getValues('duration')?.replace('d', ' д.').replace('h', ' ч.') },
                ...(data.enableBuyNow && data.buyNowPrice ? [{ icon: Coins, label: "Цена выкупа", value: `${parseFloat(data.buyNowPrice).toLocaleString()} UZS-COIN` }] : [])
            ] : []),
        ];
        
        return (
            <div className="space-y-3">
                {details.map(d => d.value && (
                    <div key={d.label} className="flex justify-between items-center text-sm p-3 bg-background rounded-lg">
                        <span className="flex items-center gap-2 text-muted-foreground"><d.icon className="w-4 h-4" />{d.label}</span>
                        <span className="font-semibold text-foreground">{d.value}</span>
                    </div>
                ))}
                 <div className="text-xs text-muted-foreground text-center pt-2 flex items-center justify-center gap-1.5">
                    <p>Комиссия за размещение:</p>
                    <Image src="/coin.svg" alt="UZS-COIN" width={12} height={12} />
                    <p className="font-semibold text-foreground">{listingFee.toLocaleString()} UZS-COIN</p>
                </div>
            </div>
        )
    }

    return (
        <AppLayout>
            <div className="max-w-md mx-auto">
                <Button variant="ghost" onClick={() => router.back()} className="mb-4 -ml-4">
                    <ArrowLeft className="mr-2 h-4 w-4" />Назад
                </Button>
                
                 <div className="aspect-square w-full rounded-lg mb-6 overflow-hidden relative bg-muted/30 flex items-center justify-center"
                     style={backgroundAsset ? { 
                        backgroundImage: `url("${svgToDataUrl(backgroundAsset.svgCode)}")`,
                        backgroundSize: `${viewSettings.background.scale}%`,
                        backgroundPosition: `${viewSettings.background.translateX}% ${viewSettings.background.translateY}%`,
                    } : {}}
                >
                    <div className="absolute inset-0 z-20 pointer-events-none" style={{
                        boxShadow: `inset 0px 0px ${viewSettings.card.innerShadowBlur}px rgba(0, 0, 0, ${viewSettings.card.innerShadowOpacity})`
                    }}/>
                    {patternAsset && <PatternRenderer pattern={patternAsset} settings={viewSettings.pattern} background={backgroundAsset}/>}
                    {animationAsset && <TgsPlayer nft={{ animationAssetId: animationAsset.id }} viewSettings={viewSettings} />}
                </div>

                <div className="text-start mb-6">
                    <h1 className="text-xl font-bold">{animationAsset?.collectionName || nft.name}</h1>
                    <p className="text-sm text-muted-foreground font-medium">Коллекционный NFT #{nft.copyNumber}</p>
                </div>

                <Card className="bg-card/80 mb-6">
                    <CardHeader><CardTitle className="text-base">Редкость и атрибуты</CardTitle></CardHeader>
                    <CardContent className="divide-y divide-border/50">
                        <RarityInfo label="Модель" value={animationAsset?.modelName || '...'} icon={Wand2} percentage={animationAsset?.rarityPercent} />
                        {patternAsset && <RarityInfo label="Узор" value={patternAsset?.name || '...'} icon={Sparkles} percentage={patternAsset?.rarityPercent} />}
                        {backgroundAsset && <RarityInfo label="Фон" value={backgroundAsset?.name || '...'} icon={ImageIcon} percentage={backgroundAsset?.rarityPercent} />}
                    </CardContent>
                </Card>

                 <Form {...form}>
                    <form onSubmit={form.handleSubmit(() => {})} className="space-y-6">
                        <FormField
                            control={form.control}
                            name="sellType"
                            render={({ field }) => (
                            <FormItem className="space-y-3"><FormLabel>Тип продажи</FormLabel><FormControl>
                                <RadioGroup onValueChange={field.onChange} defaultValue={field.value} className="grid grid-cols-2 gap-4">
                                    <FormItem><RadioGroupItem value="fixed" id="fixed" className="peer sr-only" /><Label htmlFor="fixed" className="flex flex-col items-center justify-between rounded-md border-2 border-muted bg-popover p-4 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary transition-colors duration-200"><Tag className="mb-3 h-6 w-6" />Фикс. цена</Label></FormItem>
                                    <FormItem><RadioGroupItem value="auction" id="auction" className="peer sr-only" /><Label htmlFor="auction" className="flex flex-col items-center justify-between rounded-md border-2 border-muted bg-popover p-4 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary transition-colors duration-200"><Clock className="mb-3 h-6 w-6" />Аукцион</Label></FormItem>
                                </RadioGroup>
                            </FormControl><FormMessage /></FormItem>
                            )}
                        />

                        {watchedValues.sellType === 'fixed' ? (
                            <div className="space-y-6">
                                <FormField control={form.control} name="price" render={({ field }) => (
                                    <FormItem><FormLabel>Цена (UZS-COIN)</FormLabel><FormControl><div className="relative"><Landmark className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input type="number" placeholder="1000" className="pl-8 hide-number-arrows" {...field} value={field.value ?? ''} /></div></FormControl><FormMessage /></FormItem>
                                )}/>
                                <FormField control={form.control} name="allowOffers" render={({ field }) => (
                                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                                        <div className="space-y-0.5">
                                            <FormLabel className="text-base">Разрешить предложения</FormLabel>
                                            <p className="text-sm text-muted-foreground">Позволяет покупателям предлагать свою цену.</p>
                                        </div>
                                        <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                                    </FormItem>
                                )}/>
                            </div>
                        ) : (
                            <div className="space-y-6">
                                <FormField control={form.control} name="startPrice" render={({ field }) => (
                                    <FormItem><FormLabel>Стартовая цена (UZS-COIN)</FormLabel><FormControl><div className="relative"><Landmark className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input type="number" placeholder="500" className="pl-8 hide-number-arrows" {...field} value={field.value ?? ''} /></div></FormControl><FormMessage /></FormItem>
                                )}/>
                                
                                <FormField
                                    control={form.control}
                                    name="duration"
                                    render={({ field }) => (
                                    <FormItem><FormLabel>Длительность аукциона</FormLabel><Select onValueChange={field.onChange} defaultValue='2d'>
                                        <FormControl><SelectTrigger><SelectValue placeholder="Выберите длительность" /></SelectTrigger></FormControl>
                                        <SelectContent>
                                            <SelectItem value="6h">6 часов</SelectItem>
                                            <SelectItem value="18h">18 часов</SelectItem>
                                            <SelectItem value="2d">2 дня</SelectItem>
                                            <SelectItem value="5d">5 дней</SelectItem>
                                            <SelectItem value="7d">7 дней</SelectItem>
                                        </SelectContent>
                                    </Select><FormMessage /></FormItem>
                                )}/>
                                 
                                <FormField
                                    control={form.control}
                                    name="bidIncrementPercent"
                                    render={({ field }) => (
                                    <FormItem><FormLabel>Мин. шаг ставки</FormLabel><Select onValueChange={(v) => field.onChange(parseInt(v))} defaultValue={String(field.value)}>
                                        <FormControl><SelectTrigger><SelectValue placeholder="Выберите процент" /></SelectTrigger></FormControl>
                                        <SelectContent>
                                            {[1, 2, 3, 4, 5].map(p => <SelectItem key={p} value={String(p)}>{p}%</SelectItem>)}
                                        </SelectContent>
                                    </Select><FormMessage /></FormItem>
                                )}/>

                                <FormField control={form.control} name="enableAntiSnipe" render={({ field }) => (
                                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                                        <div className="space-y-0.5">
                                            <FormLabel className="text-base">Защита от снайпинга</FormLabel>
                                            <p className="text-sm text-muted-foreground">Продлевает аукцион на 5 минут при ставке в последнюю минуту.</p>
                                        </div>
                                        <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                                    </FormItem>
                                )}/>
                                <FormField control={form.control} name="enableBuyNow" render={({ field }) => (
                                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                                        <div className="space-y-0.5">
                                            <FormLabel className="text-base">Цена для выкупа</FormLabel>
                                            <p className="text-sm text-muted-foreground">Позволяет выкупить лот сразу по указанной цене.</p>
                                        </div>
                                        <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                                    </FormItem>
                                )}/>
                                {watchedValues.enableBuyNow && (
                                     <FormField control={form.control} name="buyNowPrice" render={({ field }) => (
                                        <FormItem><FormLabel>Цена выкупа (UZS-COIN)</FormLabel><FormControl><div className="relative"><Landmark className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input type="number" placeholder="2000" className="pl-8 hide-number-arrows" {...field} value={field.value ?? ''} /></div></FormControl><FormMessage /></FormItem>
                                    )}/>
                                )}
                            </div>
                        )}
                        
                         <Sheet>
                            <SheetTrigger asChild>
                                <Button type="button" disabled={!form.formState.isValid || isSubmitting} className="w-full !mt-8 !py-6 !text-base">
                                    {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                    Выставить на продажу
                                </Button>
                            </SheetTrigger>
                            <SheetContent side="bottom" className="p-0 rounded-t-lg bg-card border-t border-border/50">
                                <SheetHeader className="p-4 text-left border-b border-border/50">
                                    <SheetTitle>Подтверждение продажи</SheetTitle>
                                    <SheetDescription>Пожалуйста, проверьте детали вашего лота перед публикацией.</SheetDescription>
                                </SheetHeader>
                                <div className="p-4 space-y-4">
                                    {renderConfirmationDetails()}
                                </div>
                                <SheetFooter className="p-4 border-t bg-card mt-auto">
                                    <div className="grid grid-cols-2 gap-2 w-full">
                                        <SheetClose asChild>
                                            <Button variant="outline">Отмена</Button>
                                        </SheetClose>
                                        <Button onClick={form.handleSubmit(handleFinalSubmit)} disabled={isSubmitting}>
                                            {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : null}
                                            Подтвердить
                                        </Button>
                                    </div>
                                </SheetFooter>
                            </SheetContent>
                        </Sheet>
                    </form>
                </Form>
            </div>
        </AppLayout>
    );
}
