
'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase';
import { doc, getDoc, collection, query, where, getDocs, updateDoc, arrayUnion, arrayRemove, Timestamp, runTransaction, increment, serverTimestamp, addDoc, orderBy, writeBatch, deleteDoc } from 'firebase/firestore';
import type { Listing, Report, Bid, AuctionSession } from '@/types/market';
import type { UniqueNft, AnimatedAsset, Pattern, Background, ProfileData, NftItem, NftTransfer } from '@/types/collections';
import { useToast } from '@/hooks/use-toast';
import AppLayout from '@/components/AppLayout';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, Landmark, Tag, Clock, CheckCircle2, Gavel, Loader2, User, Trophy, Shield, Crown, ShoppingCart, Wand2, Sparkles, ImageIcon, Heart, Share2, MoreVertical, RefreshCw, MessageSquareWarning, Send, Plus, LineChart as LineChartIcon, History, ArrowRight, ArrowLeftRight, GitCompareArrows } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { format, formatDistanceToNow, formatDistanceToNowStrict, intervalToDuration } from 'date-fns';
import { ru } from 'date-fns/locale';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import useSWR from 'swr';
import useGlobalNftAppearance from '@/hooks/useGlobalNftAppearance';
import { TgsPlayer, PatternRenderer, svgToDataUrl } from '@/components/renderers';
import BuyNftSheet from '@/components/market/BuyNftSheet';
import MakeOfferSheet from '@/components/market/MakeOfferSheet';
import MakeBidSheet from '@/components/market/MakeBidSheet';
import Image from 'next/image';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import NicknameDisplay from '@/components/shared/NicknameDisplay';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer } from 'recharts';
import { Table, TableBody, TableCell, TableHeader, TableHead, TableRow } from '@/components/ui/table';

const fetcher = async ([key, id]: [string, string | undefined]): Promise<any> => {
    if (!id) return null;
    const docRef = doc(db, key, id);
    const docSnap = await getDoc(docRef);
    return docSnap.exists() ? { id: docSnap.id, ...docSnap.data() } : null;
};

const fetchAuctionSession = async ([_key, listingId, sessionId]: [string, string | null, string | null]): Promise<AuctionSession | null> => {
    if (!listingId || !sessionId) return null;
    const docRef = doc(db, 'market_listings', listingId, 'auctions', sessionId);
    const docSnap = await getDoc(docRef);
    return docSnap.exists() ? { id: docSnap.id, ...docSnap.data() } as AuctionSession : null;
}

interface EnrichedBid extends Bid {
    bidderProfile?: ProfileData;
}

interface EnrichedTransfer extends NftTransfer {
    senderProfile?: ProfileData;
    recipientProfile?: ProfileData;
}

const bidsFetcher = async ([_key, listingId, sessionId]: [string, string | null, string | null]): Promise<EnrichedBid[]> => {
    if (!listingId || !sessionId) return [];
    const bidsRef = collection(db, 'market_listings', listingId, 'auctions', sessionId, 'bids');
    const q = query(bidsRef, orderBy('timestamp', 'desc'));
    const snapshot = await getDocs(q);
    const bids = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Bid));

    // Fetch user profiles for each bid
    if (bids.length === 0) return [];
    const userIds = [...new Set(bids.map(b => b.userId))];

    const usersRef = collection(db, 'users');
    const usersQuery = query(usersRef, where('__name__', 'in', userIds));
    const usersSnapshot = await getDocs(usersQuery);
    const usersMap = new Map<string, ProfileData>();
    usersSnapshot.forEach(doc => {
        usersMap.set(doc.id, { uid: doc.id, ...doc.data() } as ProfileData);
    });

    return bids.map(bid => ({
        ...bid,
        bidderProfile: usersMap.get(bid.userId)
    }));
};

const salesHistoryFetcher = async ([_key, listingId]: [string, string]): Promise<EnrichedTransfer[]> => {
    if (!listingId) return [];
    const historyRef = collection(db, 'market_listings', listingId, 'history');
    const q = query(historyRef, orderBy('sentAt', 'desc'));
    const snapshot = await getDocs(q);
    const transfers = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as NftTransfer));

    const userIds = new Set<string>();
    transfers.forEach(t => {
        if (t.senderId && !t.senderId.startsWith('UZSCOIN_')) userIds.add(t.senderId);
        if (t.recipientId) userIds.add(t.recipientId);
    });

    if (userIds.size === 0) return transfers;

    const usersRef = collection(db, 'users');
    const usersQuery = query(usersRef, where('__name__', 'in', Array.from(userIds)));
    const usersSnapshot = await getDocs(usersQuery);
    const usersMap = new Map<string, ProfileData>();
    usersSnapshot.forEach(doc => {
        usersMap.set(doc.id, { uid: doc.id, ...doc.data() } as ProfileData);
    });

    return transfers.map(t => ({
        ...t,
        senderProfile: t.senderId ? usersMap.get(t.senderId) : undefined,
        recipientProfile: t.recipientId ? usersMap.get(t.recipientId) : undefined,
    }));
};

const salesStatsFetcher = async ([_key, listingId]: [string, string]): Promise<any[]> => {
    if (!listingId) return [];
    const statsRef = collection(db, 'market_listings', listingId, 'stats');
    const q = query(statsRef, orderBy('timestamp', 'asc'));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => doc.data());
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


const UZS_COIN_TO_SUM_RATE = 100;

function formatDuration(duration: Duration) {
    const parts: string[] = [];
    if (duration.days) parts.push(`${duration.days}д`);
    if (duration.hours) parts.push(`${duration.hours}ч`);
    if (duration.minutes) parts.push(`${duration.minutes}м`);
    if (parts.length === 0 && duration.seconds) {
        if (duration.seconds > 0) {
            parts.push(`${duration.seconds}с`);
        } else {
            return '0с';
        }
    }
    return parts.slice(0, 3).join(' ');
}

export default function ListingDetailPage() {
    const { currentUser, loading: authLoading } = useAuth();
    const router = useRouter();
    const params = useParams();
    const searchParams = useSearchParams();
    const { toast } = useToast();
    const lottieRef = useRef<any>(null);
    const { settings: globalNftSettings, isLoading: isSettingsLoading } = useGlobalNftAppearance();

    const listingId = params.listingId as string;
    const fromCollection = searchParams.get('from') === 'collection';

    const swrOptions = { revalidateOnFocus: false };

    const { data: listing, isLoading: isListingLoading, mutate: mutateListing } = useSWR<Listing | null>(listingId ? ['market_listings', listingId] : null, fetcher, swrOptions);
    const { data: auctionSession, isLoading: isSessionLoading, mutate: mutateSession } = useSWR(listing?.id ? ['auction_session', listing.id, listing.currentAuctionId] : null, fetchAuctionSession, swrOptions);

    const { data: nft, isLoading: isNftLoading } = useSWR<UniqueNft | null>(listing?.instanceId ? ['uniqueNFTs', listing.instanceId] : null, fetcher, swrOptions);
    const { data: seller, isLoading: isSellerLoading } = useSWR<ProfileData | null>(listing?.sellerId ? ['users', listing.sellerId] : null, fetcher, swrOptions);
    const { data: animationAsset, isLoading: isAnimationLoading } = useSWR<AnimatedAsset | null>(nft?.animationAssetId ? ['animated_assets', nft.animationAssetId] : null, fetcher, swrOptions);
    const { data: patternAsset, isLoading: isPatternLoading } = useSWR<Pattern | null>(nft?.patternAssetId ? ['patterns', nft.patternAssetId] : null, fetcher, swrOptions);
    const { data: backgroundAsset, isLoading: isBackgroundLoading } = useSWR<Background | null>(nft?.backgroundAssetId ? ['backgrounds', nft.backgroundAssetId] : null, fetcher, swrOptions);
    
    const { data: highestBidderProfile, isLoading: isBidderProfileLoading } = useSWR(auctionSession?.highestBidder?.userId ? ['users', auctionSession.highestBidder.userId] : null, fetcher, swrOptions);
    const { data: bids, isLoading: areBidsLoading, mutate: mutateBids } = useSWR<EnrichedBid[]>(auctionSession?.type === 'auction' ? ['listing_bids', listingId, auctionSession.id] : null, bidsFetcher, swrOptions);

    const { data: transferHistory, isLoading: isHistoryLoading } = useSWR(['sales_history', listingId], salesHistoryFetcher, swrOptions);
    const { data: salesStats, isLoading: isSalesStatsLoading } = useSWR(['sales_stats', listingId], salesStatsFetcher, swrOptions);


    const { data: botLinks } = useSWR('botLinks', () => fetcher(['settings', 'botLinks']), swrOptions);


    const { data: existingReport, mutate: mutateReport } = useSWR(currentUser?.uid && listingId ? ['report_check', listingId, currentUser.uid] : null, async ([, listId, userId]) => {
        if (!userId || !listId) return null;
        const reportQuery = query(collection(db, 'reports'), where('listingId', '==', listId), where('reporterId', '==', userId), where('status', '!=', 'resolved'));
        const snapshot = await getDocs(reportQuery);
        if (!snapshot.empty) {
            return snapshot.docs[0].data() as Report;
        }
        return null;
    }, swrOptions);

    const [timeLeft, setTimeLeft] = useState('');
    const [isResolving, setIsResolving] = useState(false);

    const [userCoinBalance, setUserCoinBalance] = useState(0);
    const [isBuySheetOpen, setIsBuySheetOpen] = useState(false);
    const [isOfferSheetOpen, setIsOfferSheetOpen] = useState(false);
    const [isBidSheetOpen, setIsBidSheetOpen] = useState(false);
    const [isMenuSheetOpen, setIsMenuSheetOpen] = useState(false);
    const [reportText, setReportText] = useState('');
    const [isSubmittingReport, setIsSubmittingReport] = useState(false);

    const highestBid = useMemo(() => auctionSession?.highestBidder, [auctionSession]);
    const displayListing = useMemo(() => {
      if (!listing) return null;
      if (!auctionSession) return listing;
      return { ...listing, activeAuctionSession: auctionSession };
    }, [listing, auctionSession]);


    const isOwner = useMemo(() => currentUser?.uid === listing?.sellerId, [currentUser, listing]);
    const hasUserLiked = useMemo(() => listing?.likedBy?.includes(currentUser?.uid ?? ''), [listing, currentUser]);

    const loadUserBalance = useCallback(async () => {
        if (!currentUser) return;
        const userDocRef = doc(db, 'users', currentUser.uid);
        const userDocSnap = await getDoc(userDocRef);
        if (userDocSnap.exists()) {
            setUserCoinBalance(userDocSnap.data().uzs_coin_balance || 0);
        }
    }, [currentUser]);

    const resolveAuction = useCallback(async () => {
        if (!listing || !auctionSession || !currentUser || auctionSession.type !== 'auction' || auctionSession.status !== 'active' || isResolving) return;

        setIsResolving(true);
        toast({ title: 'Аукцион завершен', description: 'Подводим итоги...' });

        try {
            await runTransaction(db, async (transaction) => {
                const listingDocRef = doc(db, 'market_listings', listingId);
                const sessionDocRef = doc(db, 'market_listings', listingId, 'auctions', auctionSession.id);
                
                const sessionDoc = await transaction.get(sessionDocRef);
                if (!sessionDoc.exists() || sessionDoc.data().status !== 'active') {
                    throw new Error("Аукцион уже завершен или не найден.");
                }

                const uniqueNftRef = doc(db, 'uniqueNFTs', listing.instanceId);
                const localHighestBid = sessionDoc.data().highestBidder;

                if (localHighestBid) { // Case with a winner
                    const winnerUserRef = doc(db, 'users', localHighestBid.userId);
                    const sellerUserRef = doc(db, 'users', listing.sellerId);

                    const finalAmount = auctionSession.currentPrice!;

                    transaction.update(sellerUserRef, { uzs_coin_balance: increment(finalAmount) });
                    transaction.update(uniqueNftRef, { ownerId: localHighestBid.userId });
                    
                    const recipientOwnedNftRef = doc(db, 'users', localHighestBid.userId, 'ownedNfts', listing.instanceId);
                    transaction.set(recipientOwnedNftRef, {
                        instanceId: listing.instanceId,
                        type: 'unique',
                        pinned: false,
                        level: 1,
                        purchasedAt: Timestamp.now(),
                    });
                    
                    const saleStatRef = doc(collection(db, 'market_listings', listingId, 'stats'));
                    transaction.set(saleStatRef, {
                        price: finalAmount,
                        timestamp: serverTimestamp(),
                        userId: localHighestBid.userId
                    });

                    const wonAuctionTransfer: Partial<NftTransfer> = {
                        instanceId: listing.instanceId,
                        type: 'won-auction',
                        price: finalAmount,
                        fee: 0,
                        currency: 'UZS_COIN',
                        senderId: 'UZSCOIN_AUCTION',
                        recipientId: localHighestBid.userId,
                        sentAt: serverTimestamp(),
                        comment: `Вы выиграли аукцион, сделав самую высокую ставку.`,
                    };
                    const historyDocRef = doc(collection(db, 'market_listings', listingId, 'history'));
                    transaction.set(historyDocRef, wonAuctionTransfer);

                    transaction.update(sessionDocRef, { status: 'sold' });
                    transaction.update(listingDocRef, { sellerId: localHighestBid.userId, status: 'not-selling', currentAuctionId: null, winnerId: localHighestBid.userId, auctionHistory: arrayUnion(auctionSession.id) });

                } else { // Case with no bids
                    transaction.update(sessionDocRef, { status: 'ended' });
                    transaction.update(listingDocRef, { status: 'not-selling', currentAuctionId: null, auctionHistory: arrayUnion(auctionSession.id) });
                }
            });

            toast({
                title: "Итоги подведены!",
                description: "Результаты аукциона зафиксированы.",
            });
            mutateListing();
            mutateSession();

        } catch (error: any) {
            console.error("Error resolving auction:", error);
            toast({
                variant: "destructive",
                title: "Ошибка завершения аукциона",
                description: error.message || "Не удалось подвести итоги. Попробуйте обновить страницу.",
            });
        } finally {
            setIsResolving(false);
        }
    }, [listing, auctionSession, currentUser, listingId, toast, mutateListing, mutateSession, isResolving]);

    useEffect(() => {
        if (currentUser) {
            loadUserBalance();
        }
    }, [currentUser, loadUserBalance]);

    useEffect(() => {
        if (auctionSession?.type === 'auction' && auctionSession.endsAt) {
            const endsAtDate = (auctionSession.endsAt as any).toDate();
            let interval: NodeJS.Timeout | undefined;

            const updateTimer = () => {
                const now = new Date();
                if (now > endsAtDate) {
                    setTimeLeft('Аукцион завершен');
                    if (auctionSession.status === 'active') {
                        resolveAuction();
                    }
                    if (interval) clearInterval(interval);
                } else {
                    const duration = intervalToDuration({ start: now, end: endsAtDate });
                    setTimeLeft(formatDuration(duration));
                }
            };

            if (auctionSession.status === 'active') {
                interval = setInterval(updateTimer, 1000);
                updateTimer();
            } else {
                setTimeLeft('Аукцион завершен');
            }

            return () => {
                if (interval) clearInterval(interval);
            };
        }
    }, [auctionSession, resolveAuction]);

    const handleToggleLike = async () => {
        if (!currentUser || !listingId) return;

        const listingRef = doc(db, 'market_listings', listingId);
        const newLikedBy = hasUserLiked ? arrayRemove(currentUser.uid) : arrayUnion(currentUser.uid);

        try {
            await updateDoc(listingRef, { likedBy: newLikedBy });
            mutateListing();
        } catch (error) {
            console.error("Error toggling like:", error);
            toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось поставить лайк.' });
        }
    };

    const handleShare = async () => {
        if (!botLinks || !listingId) {
             toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось сгенерировать ссылку.' });
            return;
        }
        const shareUrl = `${botLinks.mainBotUrl}uzscoin_auction-${listingId}`;
        try {
            await navigator.clipboard.writeText(shareUrl);
            toast({ title: 'Ссылка скопирована', description: 'Ссылка на лот скопирована в буфер обмена.' });
        } catch (error) {
            console.error('Error copying to clipboard:', error);
            toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось скопировать ссылку.' });
        }
    };

    const handleSubmitReport = async () => {
        if (!currentUser || !listing || !nft || !reportText.trim() || existingReport) return;
        setIsSubmittingReport(true);
        try {
            const reportData: Omit<Report, 'id'> = {
                listingId: listing.id,
                nftName: nft.name,
                reporterId: currentUser.uid,
                sellerId: listing.sellerId,
                reportText: reportText.trim(),
                status: 'pending',
                createdAt: Timestamp.now(),
            };
            await addDoc(collection(db, 'reports'), reportData);
            toast({ title: 'Жалоба отправлена', description: 'Спасибо! Администрация рассмотрит вашу жалобу.' });
            mutateReport();
            setIsMenuSheetOpen(false);
            setReportText('');
        } catch (error) {
            console.error('Error submitting report:', error);
            toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось отправить жалобу.' });
        } finally {
            setIsSubmittingReport(false);
        }
    };

    const isLoading = authLoading || isSettingsLoading || isListingLoading || isSessionLoading || isNftLoading || isSellerLoading || isAnimationLoading || isPatternLoading || isBackgroundLoading || areBidsLoading || isBidderProfileLoading || isHistoryLoading || isSalesStatsLoading;

    const nextMinBid = useMemo(() => {
        if (!auctionSession) return 0;
        const currentPrice = auctionSession.currentPrice || 0;
        const incrementPercent = auctionSession.bidIncrementPercent || 1;
        const increment = currentPrice * (incrementPercent / 100);
        return Math.max(auctionSession.startPrice || 0, Math.round((currentPrice + increment) * 100) / 100);
    }, [auctionSession]);

    if (isLoading) {
        return (
            <AppLayout>
                <div className="max-w-4xl mx-auto">
                    <Skeleton className="h-9 w-48 mb-6" />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                        <Skeleton className="aspect-square w-full rounded-lg" />
                        <div className="space-y-6">
                            <Skeleton className="h-10 w-3/4" />
                            <Skeleton className="h-5 w-1/4" />
                            <Skeleton className="h-20 w-full" />
                            <Card><CardContent className="p-4 space-y-4">
                                <Skeleton className="h-12 w-full" />
                                <Skeleton className="h-10 w-full" />
                            </CardContent></Card>
                        </div>
                    </div>
                </div>
            </AppLayout>
        );
    }

    if (!listing || !nft || !seller || !globalNftSettings || !animationAsset) {
        return (
            <AppLayout>
                <div className="text-center py-10">
                    <p>Лот не найден.</p>
                    <Button onClick={() => router.push('/auction')} className="mt-4">Вернуться на аукцион</Button>
                </div>
            </AppLayout>
        );
    }

    const isAuctionOver = auctionSession?.status === 'ended' || auctionSession?.status === 'sold';
    const isNotForSale = listing.status === 'not-selling';

    const replayAnimation = () => {
        if (lottieRef.current) {
            lottieRef.current.stop();
            lottieRef.current.play();
        }
    };

    const viewSettings = globalNftSettings.auctionDetail;
    const backgroundStyle = backgroundAsset ? {
        backgroundImage: `url("${svgToDataUrl(backgroundAsset.svgCode)}")`,
        backgroundSize: `${viewSettings.background.scale}%`,
        backgroundPosition: `${viewSettings.background.translateX}% ${viewSettings.background.translateY}%`
    } : {};
    const cardShadowStyle = {
        boxShadow: `inset 0px 0px ${viewSettings.card.innerShadowBlur}px rgba(0, 0, 0, ${viewSettings.card.innerShadowOpacity})`,
    } as React.CSSProperties;

    const sumPrice = auctionSession?.price ? (auctionSession.price * UZS_COIN_TO_SUM_RATE).toLocaleString() : null;
    const startSumPrice = auctionSession?.startPrice ? (auctionSession.startPrice * UZS_COIN_TO_SUM_RATE).toLocaleString() : null;
    const currentSumPrice = auctionSession?.currentPrice ? (auctionSession.currentPrice * UZS_COIN_TO_SUM_RATE).toLocaleString() : null;
    
    const getEventTypeDisplay = (type: NftTransfer['type']): { icon: React.ElementType, label: string } => {
        switch (type) {
            case 'sold': return { icon: ShoppingCart, label: 'Продажа' };
            case 'listed-fixed': return { icon: Plus, label: 'Фикс. цена' };
            case 'transferred': return { icon: GitCompareArrows, label: 'Передача' };
            case 'upgraded': return { icon: Wand2, label: 'Улучшение' };
            case 'listed-auction': return { icon: Gavel, label: 'Аукцион' };
            case 'won-auction': return { icon: Trophy, label: 'Победа' };
            case 'returned': return { icon: ArrowLeft, label: 'Возврат' };
            case 'ignited': return { icon: Sparkles, label: 'Сожжение' };
            default: return { icon: History, label: type };
        }
    };


    return (
        <AppLayout activeItem="/auction">
            <div className="max-w-4xl mx-auto space-y-8">
                <div className="relative">
                    <Button variant="ghost" onClick={() => router.back()} className="-ml-4">
                        <ArrowLeft className="mr-2 h-4 w-4" />
                        {fromCollection ? 'Назад в коллекцию' : 'Назад на аукцион'}
                    </Button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="relative flex flex-col items-center justify-center p-4 rounded-lg bg-card/50 aspect-square overflow-hidden" style={backgroundStyle}>
                        <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 20, ...cardShadowStyle }} />

                        <div className="absolute top-4 left-4 z-40">
                            <Button variant="ghost" size="icon" className="h-8 w-auto px-2 rounded-full bg-black/20 text-white hover:bg-black/30 backdrop-blur-sm" onClick={handleToggleLike}>
                                <Heart className={cn("w-4 h-4 mr-1.5", hasUserLiked && "text-red-500 fill-red-500")} />
                                <span className="text-sm font-semibold">{listing.likedBy?.length || 0}</span>
                            </Button>
                        </div>
                        <div className="absolute top-4 right-4 z-40 flex items-center gap-2">
                            <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full bg-black/20 text-white hover:bg-black/30 backdrop-blur-sm" onClick={handleShare}>
                                <Share2 className="w-4 h-4" />
                            </Button>
                            <Sheet open={isMenuSheetOpen} onOpenChange={setIsMenuSheetOpen}>
                                <SheetTrigger asChild>
                                    <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full bg-black/20 text-white hover:bg-black/30 backdrop-blur-sm"><MoreVertical className="w-4 h-4" /></Button>
                                </SheetTrigger>
                                <SheetContent side="bottom" className="p-0 rounded-t-lg bg-card border-t border-border/50 flex flex-col">
                                    <SheetHeader className="p-4 border-b border-border/50">
                                        <SheetTitle>Действия с лотом</SheetTitle>
                                    </SheetHeader>
                                    <div className="p-4 space-y-2">
                                        <Button variant="outline" className="w-full justify-start" onClick={() => { mutateListing(); mutateSession(); setIsMenuSheetOpen(false); }}>
                                            <RefreshCw className="mr-1.5 h-4 w-4" /> Обновить данные
                                        </Button>
                                        <Card className="p-4 mt-2">
                                            <h4 className="font-semibold text-lg mb-2">Пожаловаться</h4>
                                            {existingReport ? (
                                                <div>
                                                    <p className="text-sm text-green-500 font-semibold mb-2">Вы уже отправили жалобу:</p>
                                                    <p className="text-sm text-muted-foreground p-3 bg-muted/50 rounded-md">{existingReport.reportText}</p>
                                                </div>
                                            ) : (
                                                <div className="space-y-2">
                                                    <Textarea placeholder="Опишите причину жалобы..." value={reportText} onChange={(e) => setReportText(e.target.value)} maxLength={300} />
                                                    <Button className="w-full" onClick={handleSubmitReport} disabled={!reportText.trim() || isSubmittingReport}>
                                                        {isSubmittingReport ? <Loader2 className="animate-spin mr-1.5" /> : <Send className="mr-1.5 h-4 w-4" />}
                                                        Отправить
                                                    </Button>
                                                </div>
                                            )}
                                        </Card>
                                    </div>
                                </SheetContent>
                            </Sheet>
                        </div>

                        {patternAsset && <PatternRenderer pattern={patternAsset} settings={viewSettings.pattern} background={backgroundAsset}/>}
                        {animationAsset && <TgsPlayer nft={{ animationAssetId: animationAsset.id }} viewSettings={viewSettings} lottieRef={lottieRef} onClick={replayAnimation} />}
                    </div>

                    <div className="space-y-6">
                        <div>
                            <h1 className="text-2xl font-bold text-foreground">
                                {nft.name} {nft.copyNumber && `#${nft.copyNumber}`}
                            </h1>
                        </div>

                        {isNotForSale ? (
                            <div className="p-4 text-center bg-muted/50 rounded-lg">
                                <p className="font-semibold text-foreground">Этот NFT не продается</p>
                                <p className="text-sm text-muted-foreground">Он находится в частной коллекции.</p>
                            </div>
                        ) : auctionSession?.type === 'fixed' ? (
                            <div className="space-y-4">
                                <div className="text-start">
                                    <p className="text-sm text-muted-foreground">Цена</p>
                                    <div className="flex items-baseline gap-3">
                                        <div className="flex items-center gap-2">
                                            <Image src="/coin.svg" alt="UZS-COIN" width={28} height={28} />
                                            <span className="text-3xl font-bold text-foreground">{auctionSession.price?.toLocaleString()}</span>
                                        </div>
                                        {sumPrice && (
                                            <p className="text-base text-muted-foreground">
                                                ≈ {sumPrice} UZS
                                            </p>
                                        )}
                                    </div>
                                </div>
                                <div className={cn("grid gap-2", auctionSession.allowOffers ? "grid-cols-2" : "grid-cols-1")}>
                                    <Button className="w-full h-auto flex flex-col py-2" disabled={isOwner} onClick={() => setIsBuySheetOpen(true)}>
                                        <ShoppingCart className="w-5 h-5 mb-1" />
                                        <span className="text-xs">Купить</span>
                                    </Button>
                                    {auctionSession.allowOffers && (
                                        <Button variant="outline" className="w-full h-auto flex flex-col py-2" disabled={isOwner} onClick={() => setIsOfferSheetOpen(true)}>
                                            <Tag className="w-5 h-5 mb-1" />
                                            <span className="text-xs">Предложить</span>
                                        </Button>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                <div className="text-start">
                                    <p className="text-sm text-muted-foreground">Аукцион заканчивается через</p>
                                    <p className="text-xl font-bold text-foreground">{timeLeft}</p>
                                </div>

                                <Card className="bg-card/90 p-4 space-y-4">
                                    {highestBid ? (
                                        <div className="flex items-center justify-between">
                                             <div className="flex items-center gap-2">
                                                <Avatar className="w-8 h-8">
                                                    <AvatarImage src={highestBidderProfile?.photoURL || undefined} />
                                                    <AvatarFallback>{highestBidderProfile?.nickname?.charAt(0)}</AvatarFallback>
                                                </Avatar>
                                                <div className="text-sm">
                                                    <p className="text-muted-foreground">Текущая ставка от</p>
                                                    <NicknameDisplay userId={highestBid.userId} />
                                                </div>
                                            </div>
                                            <div className="flex flex-col items-end">
                                                <p className="text-lg font-bold text-primary flex items-center justify-end gap-1.5">
                                                    <Image src="/coin.svg" alt="UZS" width={16} height={16} />
                                                    {auctionSession?.currentPrice?.toLocaleString()}
                                                </p>
                                                {currentSumPrice && <p className="text-xs text-muted-foreground">≈ {currentSumPrice} UZS</p>}
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="flex items-center justify-between">
                                            <p className="text-sm text-muted-foreground">Начальная цена</p>
                                            <div className="flex flex-col items-end">
                                                 <p className="text-lg font-bold text-primary flex items-center justify-end gap-1.5">
                                                    <Image src="/coin.svg" alt="UZS" width={16} height={16} />
                                                    {auctionSession?.startPrice?.toLocaleString()}
                                                </p>
                                                 {startSumPrice && <p className="text-xs text-muted-foreground">≈ {startSumPrice} UZS</p>}
                                            </div>
                                        </div>
                                    )}
                                </Card>
                                
                                {highestBid && !isAuctionOver && (
                                    <div className="text-sm text-muted-foreground flex items-center justify-left gap-2">
                                        <span>След. мин. ставка:</span>
                                        <Image src="/coin.svg" alt="UZS" width={14} height={14} />
                                        <span className="font-semibold text-foreground">{nextMinBid.toLocaleString()}</span>
                                    </div>
                                )}

                                <div className="grid grid-cols-2 gap-2">
                                    <Button variant="default" className="w-full h-auto py-2 flex flex-col" disabled={isAuctionOver || (isOwner && !highestBid)} onClick={() => setIsBidSheetOpen(true)}>
                                        <Gavel className="w-5 h-5 mb-1" />
                                        <span className="text-xs">Сделать ставку</span>
                                    </Button>
                                    {auctionSession?.buyNowPrice && (
                                        <Button variant="outline" className="w-full h-auto py-2 flex flex-col" disabled={isOwner || isAuctionOver} onClick={() => setIsBuySheetOpen(true)}>
                                            <ShoppingCart className="w-5 h-5 mb-1" />
                                            <span className="text-xs">Купить сейчас</span>
                                        </Button>
                                    )}
                                </div>

                                {isAuctionOver && auctionSession?.status !== 'active' && <p className="text-sm text-center text-red-500 font-semibold">Аукцион завершен</p>}
                            </div>
                        )}

                        {listing.status === 'ended' && auctionSession?.type === 'auction' && listing.winnerId && (
                            <Card className="bg-card/80">
                                <CardHeader>
                                    <CardTitle className="text-base flex items-center gap-2">
                                        <Trophy className="text-primary w-5 h-5" />Результаты аукциона
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="flex items-center gap-2">
                                    <p>Победитель:</p>
                                    <NicknameDisplay userId={listing.winnerId} />
                                </CardContent>
                            </Card>
                        )}
                    </div>
                </div>

                <Tabs defaultValue="info" className="w-full">
                    <TabsList className="flex flex-nowrap overflow-x-scroll whitespace-nowrap hide-scrollbar bg-transparent p-0 justify-start gap-6">
                        {auctionSession?.type === 'auction' && (
                            <TabsTrigger value="bids" className="text-base font-semibold data-[state=active]:text-primary data-[state=inactive]:text-muted-foreground p-0 bg-transparent relative after:content-[''] after:absolute after:left-0 after:-bottom-2 after:h-1 after:w-full after:bg-primary after:rounded-full after:transition-transform after:duration-300 after:scale-x-0 data-[state=active]:after:scale-x-100">Ставки</TabsTrigger>
                        )}
                        <TabsTrigger value="info" className="text-base font-semibold data-[state=active]:text-primary data-[state=inactive]:text-muted-foreground p-0 bg-transparent relative after:content-[''] after:absolute after:left-0 after:-bottom-2 after:h-1 after:w-full after:bg-primary after:rounded-full after:transition-transform after:duration-300 after:scale-x-0 data-[state=active]:after:scale-x-100">Информация</TabsTrigger>
                        <TabsTrigger value="stats" className="text-base font-semibold data-[state=active]:text-primary data-[state=inactive]:text-muted-foreground p-0 bg-transparent relative after:content-[''] after:absolute after:left-0 after:-bottom-2 after:h-1 after:w-full after:bg-primary after:rounded-full after:transition-transform after:duration-300 after:scale-x-0 data-[state=active]:after:scale-x-100">Статистика</TabsTrigger>
                        <TabsTrigger value="history" className="text-base font-semibold data-[state=active]:text-primary data-[state=inactive]:text-muted-foreground p-0 bg-transparent relative after:content-[''] after:absolute after:left-0 after:-bottom-2 after:h-1 after:w-full after:bg-primary after:rounded-full after:transition-transform after:duration-300 after:scale-x-0 data-[state=active]:after:scale-x-100">История</TabsTrigger>
                    </TabsList>

                    {auctionSession?.type === 'auction' && (
                        <TabsContent value="bids" className="mt-4">
                             <div className="space-y-3">
                                {bids && bids.length > 0 ? (
                                    bids.map((bid, index) => {
                                         const isTopBid = index === 0;
                                         return (
                                            <div key={bid.id} className={cn("relative overflow-hidden flex items-center justify-between text-sm p-3 rounded-lg", isTopBid ? "bg-primary/20" : "bg-muted/50")}>
                                                {isTopBid && (
                                                    <div className="ribbon-wrapper">
                                                        <div className="ribbon bg-red-600">TOP</div>
                                                    </div>
                                                )}
                                                <div className="flex items-center gap-2">
                                                    <Avatar className="w-8 h-8">
                                                        <AvatarImage src={bid.bidderProfile?.photoURL || `https://api.dicebear.com/8.x/bottts/svg?seed=${bid.userId}`} />
                                                        <AvatarFallback>{bid.bidderProfile?.nickname.charAt(0) || '?'}</AvatarFallback>
                                                    </Avatar>
                                                    <div>
                                                        <NicknameDisplay userId={bid.userId} />
                                                        <p className="text-xs text-muted-foreground">{formatDistanceToNow(bid.timestamp?.toDate(), { addSuffix: true, locale: ru })}</p>
                                                    </div>
                                                </div>
                                                <p className="font-semibold text-primary">{bid.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                                            </div>
                                        )
                                    })
                                ) : (
                                    <p className="text-muted-foreground text-center py-4">Ставок еще не было.</p>
                                )}
                            </div>
                        </TabsContent>
                    )}

                    <TabsContent value="info" className="mt-4">
                        <Card className="bg-card/80">
                            <CardHeader><CardTitle className="text-base">Атрибуты и редкость</CardTitle></CardHeader>
                            <CardContent className="divide-y divide-border/50">
                                <RarityInfo label="Модель" value={animationAsset?.modelName || '...'} icon={Wand2} percentage={animationAsset?.rarityPercent} />
                                {patternAsset && <RarityInfo label="Узор" value={patternAsset?.name || '...'} icon={Sparkles} percentage={patternAsset?.rarityPercent} />}
                                {backgroundAsset && <RarityInfo label="Фон" value={backgroundAsset?.name || '...'} icon={ImageIcon} percentage={backgroundAsset?.rarityPercent} />}
                            </CardContent>
                        </Card>
                    </TabsContent>

                     <TabsContent value="stats" className="mt-4">
                        <Card className="bg-card/80">
                             <CardHeader><CardTitle className="text-base flex items-center gap-2"><LineChartIcon className="text-primary"/>История продаж</CardTitle></CardHeader>
                             <CardContent className="h-80">
                                {isSalesStatsLoading ? <Skeleton className="h-full w-full" /> : salesStats && salesStats.length > 0 ? (
                                    <ResponsiveContainer width="100%" height="100%">
                                        <LineChart data={salesStats} margin={{ top: 5, right: 20, left: -10, bottom: 5 }}>
                                            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border) / 0.5)" />
                                            <XAxis 
                                                dataKey="timestamp" 
                                                tickFormatter={(ts) => format(ts.toDate(), 'dd MMM', { locale: ru })}
                                                tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} 
                                            />
                                            <YAxis
                                                tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }}
                                                domain={['dataMin - 100', 'dataMax + 100']}
                                            /> 
                                            <RechartsTooltip
                                                contentStyle={{ backgroundColor: 'hsl(var(--background))', border: '1px solid hsl(var(--border))' }}
                                                labelFormatter={(label) => format(label, 'd MMMM yyyy', { locale: ru })}
                                            />
                                            <Line type="monotone" dataKey="price" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 4, fill: 'hsl(var(--primary))' }} activeDot={{ r: 6 }} />
                                        </LineChart>
                                    </ResponsiveContainer>
                                ) : <div className="h-full flex items-center justify-center text-muted-foreground">Нет данных о продажах.</div>}
                             </CardContent>
                        </Card>
                    </TabsContent>
                    
                    <TabsContent value="history" className="mt-4">
                        <Card className="bg-card/80">
                             <CardHeader><CardTitle className="text-base flex items-center gap-2"><History className="text-primary"/>История событий</CardTitle></CardHeader>
                             <CardContent>
                                {isHistoryLoading ? (
                                    <Skeleton className="h-60 w-full"/>
                                ) : (
                                    <div className="w-full overflow-x-auto hide-scrollbar">
                                        <Table className="min-w-[700px]">
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead>Событие</TableHead>
                                                    <TableHead>Сумма</TableHead>
                                                    <TableHead>От кого</TableHead>
                                                    <TableHead>Кому</TableHead>
                                                    <TableHead className="text-right">Дата</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {transferHistory && transferHistory.length > 0 ? (
                                                    transferHistory.map((t: EnrichedTransfer) => {
                                                      const {icon: EventIcon, label: eventLabel} = getEventTypeDisplay(t.type);
                                                      return (
                                                        <TableRow key={t.id}>
                                                            <TableCell className="font-medium flex items-center gap-2"><EventIcon className="w-4 h-4 text-muted-foreground" />{eventLabel}</TableCell>
                                                            <TableCell>{t.price != null ? t.price.toLocaleString() : '-'}</TableCell>
                                                            <TableCell>{t.senderId.startsWith('UZSCOIN_') ? <span className='text-primary font-semibold'>Система</span> : <NicknameDisplay userId={t.senderId} />}</TableCell>
                                                            <TableCell>{t.recipientId ? <NicknameDisplay userId={t.recipientId}/> : '-'}</TableCell>
                                                            <TableCell className="text-right text-xs text-muted-foreground">{t.sentAt ? format(t.sentAt.toDate(), 'dd.MM.yy HH:mm') : '-'}</TableCell>
                                                        </TableRow>
                                                      )
                                                    })
                                                ) : (
                                                    <TableRow>
                                                        <TableCell colSpan={5} className="h-24 text-center">История событий для этого NFT пуста.</TableCell>
                                                    </TableRow>
                                                )}
                                            </TableBody>
                                        </Table>
                                    </div>
                                )}
                             </CardContent>
                        </Card>
                    </TabsContent>
                </Tabs>
            </div>
            {displayListing && (
                <>
                    {(auctionSession?.type === 'fixed' || (auctionSession?.type === 'auction' && auctionSession.buyNowPrice)) && (
                        <BuyNftSheet
                            isOpen={isBuySheetOpen}
                            onOpenChange={setIsBuySheetOpen}
                            listing={displayListing}
                            auctionSession={auctionSession}
                            nft={nft}
                            assets={{ animationAsset, patternAsset, backgroundAsset }}
                            onSuccess={() => {
                                mutateListing();
                                mutateSession();
                                setIsBuySheetOpen(false);
                            }}
                        />
                    )}
                    {auctionSession?.type === 'fixed' && auctionSession.allowOffers && (
                        <MakeOfferSheet
                            isOpen={isOfferSheetOpen}
                            onOpenChange={setIsOfferSheetOpen}
                            listing={displayListing}
                            auctionSession={auctionSession}
                            nft={nft}
                            assets={{ animationAsset, patternAsset, backgroundAsset }}
                            onSuccess={() => {
                                setIsOfferSheetOpen(false);
                            }}
                        />
                    )}
                    {auctionSession?.type === 'auction' && (
                        <MakeBidSheet
                            isOpen={isBidSheetOpen}
                            onOpenChange={setIsBidSheetOpen}
                            listing={displayListing}
                            auctionSession={auctionSession}
                            nft={nft}
                            assets={{ animationAsset, patternAsset, backgroundAsset }}
                            onSuccess={() => {
                                mutateListing();
                                mutateSession();
                                mutateBids();
                                loadUserBalance();
                                setIsBidSheetOpen(false);
                            }}
                        />
                    )}
                </>
            )}
        </AppLayout>
    );
}

