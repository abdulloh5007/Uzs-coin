
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter } from '@/components/ui/sheet';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase';
import { doc, runTransaction, increment, Timestamp, addDoc, collection, query, where, getDocs } from 'firebase/firestore';
import type { Listing, Bid, AuctionSession } from '@/types/market';
import type { UniqueNft, AnimatedAsset, Pattern, Background } from '@/types/collections';
import { TgsPlayer, PatternRenderer, svgToDataUrl } from '../renderers';
import useGlobalNftAppearance from '@/hooks/useGlobalNftAppearance';
import { Loader2, Gavel } from 'lucide-react';
import useUserProfile from '@/hooks/use-user-profile';
import { cn } from '@/lib/utils';
import { Skeleton } from '../ui/skeleton';
import Image from 'next/image';

interface MakeBidSheetProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    listing: Listing;
    auctionSession: AuctionSession;
    nft: UniqueNft;
    assets: {
        animationAsset: AnimatedAsset;
        patternAsset: Pattern | null;
        backgroundAsset: Background | null;
    };
    onSuccess: () => void;
}

const MakeBidSheet: React.FC<MakeBidSheetProps> = ({ isOpen, onOpenChange, listing, auctionSession, nft, assets, onSuccess }) => {
    const { currentUser } = useAuth();
    const { toast } = useToast();
    const [isProcessing, setIsProcessing] = useState(false);
    const [bidAmount, setBidAmount] = useState('');
    const [existingUserBid, setExistingUserBid] = useState<Bid | null>(null);

    const { profile, isLoading: isProfileLoading, mutate: mutateProfile } = useUserProfile(currentUser?.uid);
    const { settings: globalNftSettings, isLoading: isSettingsLoading } = useGlobalNftAppearance();

    const highestBid = useMemo(() => auctionSession.highestBidder, [auctionSession]);

    const nextMinBid = useMemo(() => {
        if (!auctionSession) return 0;
        if (!highestBid) {
            return auctionSession.startPrice || 0;
        }
        const currentPrice = auctionSession.currentPrice || 0;
        const incrementPercent = auctionSession.bidIncrementPercent || 1;
        const incrementValue = currentPrice * (incrementPercent / 100);
        return Math.max(auctionSession.startPrice || 0, Math.round((currentPrice + incrementValue) * 100) / 100);
    }, [auctionSession, highestBid]);

    useEffect(() => {
        const checkForExistingBid = async () => {
            if (!currentUser || !isOpen || !auctionSession) {
                setExistingUserBid(null);
                return;
            };

            const bidsRef = collection(db, 'market_listings', listing.id, 'auctions', auctionSession.id, 'bids');
            const q = query(bidsRef, where('userId', '==', currentUser.uid));
            const snapshot = await getDocs(q);

            if (!snapshot.empty) {
                const userBidDoc = snapshot.docs[0];
                const existingBidData = { id: userBidDoc.id, ...userBidDoc.data() } as Bid;
                setExistingUserBid(existingBidData);
                const amountToTopUp = nextMinBid - (existingBidData.amount || 0);
                const roundedAmount = parseFloat(amountToTopUp.toFixed(2));
                setBidAmount(String(roundedAmount > 0 ? roundedAmount : 0));
            } else {
                setExistingUserBid(null);
                setBidAmount(String(nextMinBid));
            }
        };
        checkForExistingBid();
    }, [isOpen, nextMinBid, currentUser, listing.id, auctionSession]);

    const handlePlaceBid = async () => {
        if (!currentUser || !listing || !auctionSession || !bidAmount || isProcessing || !profile) return;
        
        const newTotalBid = (existingUserBid?.amount || 0) + parseFloat(bidAmount);

        if (auctionSession.buyNowPrice && newTotalBid >= auctionSession.buyNowPrice) {
            toast({
                variant: 'destructive',
                title: 'Ставка слишком высока',
                description: `Ваша ставка не может быть выше или равна цене выкупа (${auctionSession.buyNowPrice.toLocaleString()}). Воспользуйтесь кнопкой "Купить сейчас".`
            });
            return;
        }

        if (isNaN(newTotalBid) || newTotalBid < nextMinBid) {
            toast({ variant: 'destructive', title: 'Неверная ставка', description: `Ваша ставка должна быть не менее ${nextMinBid.toLocaleString()}.` });
            return;
        }

        const amountToDeduct = newTotalBid - (existingUserBid?.amount || 0);
        if (profile.uzs_coin_balance < amountToDeduct) {
            toast({ variant: 'destructive', title: 'Недостаточно средств', description: `Для повышения ставки не хватает ${amountToDeduct.toLocaleString()} UZS-COIN` });
            return;
        }
        
        setIsProcessing(true);
        try {
            await runTransaction(db, async (transaction) => {
                const sessionDocRef = doc(db, 'market_listings', listing.id, 'auctions', auctionSession.id);
                const bidderDocRef = doc(db, 'users', currentUser.uid);

                const sessionDoc = await transaction.get(sessionDocRef);
                const bidderDoc = await transaction.get(bidderDocRef);

                if (!sessionDoc.exists() || !bidderDoc.exists()) throw new Error("Не удалось найти данные для транзакции.");
                
                const sessionData = sessionDoc.data() as AuctionSession;
                if (sessionData.status !== 'active') throw new Error("Аукцион завершен.");
                
                const currentHighestBid = sessionData.highestBidder;
                
                const remoteNextMinBid = !currentHighestBid
                    ? sessionData.startPrice || 0
                    : Math.round(((sessionData.currentPrice || 0) * (1 + (sessionData.bidIncrementPercent || 1)/100)) * 100) / 100;

                if (newTotalBid < remoteNextMinBid) {
                    throw new Error(`Ваша ставка была перебита. Новая минимальная ставка: ${remoteNextMinBid.toLocaleString()}.`);
                }
                const fundsToDeduct = newTotalBid - (existingUserBid?.amount || 0);
                if ((bidderDoc.data()?.uzs_coin_balance || 0) < fundsToDeduct) throw new Error("Недостаточно средств.");
                
                if (currentHighestBid && currentHighestBid.userId !== currentUser.uid) {
                    const previousBidderDocRef = doc(db, 'users', currentHighestBid.userId);
                    transaction.update(previousBidderDocRef, { uzs_coin_balance: increment(currentHighestBid.amount) });
                }
                
                transaction.update(bidderDocRef, { uzs_coin_balance: increment(-fundsToDeduct) });
                
                const newBidPayload = {
                    userId: currentUser.uid,
                    amount: newTotalBid,
                    timestamp: Timestamp.now()
                };

                if (existingUserBid) {
                    const existingBidRef = doc(db, 'market_listings', listing.id, 'auctions', auctionSession.id, 'bids', existingUserBid.id);
                    transaction.update(existingBidRef, { amount: newTotalBid, timestamp: Timestamp.now() });
                } else {
                    const newBidRecordRef = doc(collection(db, 'market_listings', listing.id, 'auctions', auctionSession.id, 'bids'));
                    transaction.set(newBidRecordRef, newBidPayload);
                }
                
                let updatedEndsAt = sessionData.endsAt;
                if(sessionData.enableAntiSnipe && updatedEndsAt) {
                    const now = new Date();
                    const oneMinuteFromEnd = new Date(updatedEndsAt.toDate().getTime() - 60 * 1000);
                    if(now >= oneMinuteFromEnd) {
                        updatedEndsAt = Timestamp.fromDate(new Date(now.getTime() + 5 * 60 * 1000));
                    }
                }
                
                transaction.update(sessionDocRef, {
                    currentPrice: newTotalBid,
                    highestBidder: {
                        userId: currentUser.uid,
                        amount: newTotalBid
                    },
                    endsAt: updatedEndsAt,
                });
            });
            
            toast({ title: 'Ставка принята!', description: `Ваша ставка обновлена до ${newTotalBid.toLocaleString()} UZS-COIN.` });
            await mutateProfile();
            onSuccess();
        } catch (error: any) {
            console.error("Error placing bid:", error);
            toast({ variant: 'destructive', title: 'Ошибка', description: error.message || 'Не удалось сделать ставку.' });
        } finally {
            setIsProcessing(false);
        }
    };
    
    if (!listing || !nft || !assets.animationAsset) return null;

    const viewSettings = globalNftSettings?.card;

    const backgroundStyle = assets.backgroundAsset ? {
        backgroundImage: `url("${svgToDataUrl(assets.backgroundAsset.svgCode)}")`,
        backgroundSize: `${viewSettings?.background.scale}%`,
        backgroundPosition: `${viewSettings?.background.translateX}% ${viewSettings?.background.translateY}%`
    } : {};
    
    const cardShadowStyle = viewSettings ? {
        boxShadow: `inset 0px 0px ${viewSettings.card.innerShadowBlur}px rgba(0, 0, 0, ${viewSettings.card.innerShadowOpacity})`,
    } as React.CSSProperties : {};
    
    const newTotalBidValue = (existingUserBid?.amount || 0) + parseFloat(bidAmount || '0');

    const handleBidAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        if (val === '' || /^\d*\.?\d{0,2}$/.test(val)) {
            const numericValue = parseFloat(val);
            const currentTotal = (existingUserBid?.amount || 0) + numericValue;

            if (auctionSession.buyNowPrice && currentTotal >= auctionSession.buyNowPrice) {
                 // Don't update the state if it exceeds the buy now price
                return;
            }
            setBidAmount(val);
        }
    };
    
    const isSaveDisabled = isProcessing || isProfileLoading || !bidAmount || parseFloat(bidAmount) <= 0 || newTotalBidValue < nextMinBid || (auctionSession.buyNowPrice != null && newTotalBidValue >= auctionSession.buyNowPrice);


    return (
         <Sheet open={isOpen} onOpenChange={onOpenChange}>
            <SheetContent side="bottom" className="p-0 rounded-t-lg bg-card border-t border-border/50 flex flex-col">
                <SheetHeader className="p-4 border-b border-border/50">
                    <SheetTitle>Сделать ставку</SheetTitle>
                </SheetHeader>
                <div className="p-4 space-y-4">
                    <div className="p-3 bg-muted/50 rounded-lg flex items-center gap-3">
                         <div className="w-16 h-16 rounded-md bg-background relative overflow-hidden flex items-center justify-center" style={backgroundStyle}>
                            {isSettingsLoading ? <Skeleton className="w-full h-full"/> : viewSettings && (
                                <>
                                    <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 20, ...cardShadowStyle }} />
                                    {assets.patternAsset && <PatternRenderer pattern={assets.patternAsset} settings={viewSettings.pattern} background={assets.backgroundAsset} />}
                                    {assets.animationAsset && <TgsPlayer nft={{ animationAssetId: assets.animationAsset.id }} viewSettings={viewSettings} />}
                                </>
                            )}
                        </div>
                        <div>
                            <p className="font-bold text-foreground">{nft.name} #{nft.copyNumber}</p>
                            <p className="text-sm text-muted-foreground">{assets.animationAsset.collectionName}</p>
                        </div>
                    </div>
                    <div className="space-y-3 pt-2">
                        <div className="flex justify-between items-center">
                             <p className="text-sm font-medium">Ваша ставка</p>
                             <p className="text-xs text-muted-foreground">Мин. ставка: {nextMinBid.toLocaleString()}</p>
                        </div>
                        <div className="relative">
                            <Image src="/coin.svg" alt="UZS" width={24} height={24} className="absolute left-3 top-1/2 -translate-y-1/2" />
                            <Input 
                                type="number"
                                value={bidAmount}
                                onChange={handleBidAmountChange}
                                className="hide-number-arrows text-xl font-semibold pl-12 h-14 bg-muted/50 focus:bg-background"
                            />
                        </div>
                        {existingUserBid && (
                             <div className="text-sm text-center text-muted-foreground mt-2">
                               {existingUserBid.amount.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})} + {parseFloat(bidAmount || '0').toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})} = <span className="font-bold text-primary">{newTotalBidValue.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})} UZS-COIN</span>
                            </div>
                        )}
                    </div>
                </div>
                <SheetFooter className="p-4 border-t border-border/50 bg-card mt-auto">
                    <Button 
                        className="w-full h-12 text-base" 
                        onClick={handlePlaceBid} 
                        disabled={isSaveDisabled}
                    >
                        {isProcessing ? <Loader2 className="animate-spin" /> : <Gavel className="w-5 h-5 mr-1.5"/>}
                        Сделать ставку
                    </Button>
                </SheetFooter>
            </SheetContent>
        </Sheet>
    );
};

export default MakeBidSheet;

