
'use client';

import React, { useState, useEffect } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter } from '@/components/ui/sheet';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase';
import { doc, runTransaction, increment, Timestamp, collection, addDoc, getDoc } from 'firebase/firestore';
import type { Listing, Offer, AuctionSession } from '@/types/market';
import type { UniqueNft, AnimatedAsset, Pattern, Background } from '@/types/collections';
import { TgsPlayer, PatternRenderer, svgToDataUrl } from '../renderers';
import useGlobalNftAppearance from '@/hooks/useGlobalNftAppearance';
import { Loader2, Send } from 'lucide-react';
import useUserProfile from '@/hooks/use-user-profile';
import { cn } from '@/lib/utils';
import { Skeleton } from '../ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { addDays } from 'date-fns';
import useSWR from 'swr';


interface MakeOfferSheetProps {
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


const fetchFeeSettings = async (): Promise<{ transferFee: number }> => {
    const docRef = doc(db, 'settings', 'fees');
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
        const data = docSnap.data();
        return { transferFee: data.transferFee || 0 };
    }
    return { transferFee: 0 }; // Default fallback
};


const MakeOfferSheet: React.FC<MakeOfferSheetProps> = ({ isOpen, onOpenChange, listing, auctionSession, nft, assets, onSuccess }) => {
    const { currentUser } = useAuth();
    const { toast } = useToast();
    const [isProcessing, setIsProcessing] = useState(false);
    const [offerAmount, setOfferAmount] = useState('');
    const [durationDays, setDurationDays] = useState('3');
    const { profile, isLoading: isProfileLoading, mutate: mutateProfile } = useUserProfile(currentUser?.uid);
    const { settings: globalNftSettings, isLoading: isSettingsLoading } = useGlobalNftAppearance();
    const { data: feeSettings, isLoading: isLoadingFees } = useSWR('feeSettings', fetchFeeSettings);


    const handleMakeOffer = async () => {
        if (!currentUser || !listing || !nft || isProcessing || !offerAmount) return;

        const offerValue = parseFloat(offerAmount);
        if (isNaN(offerValue) || offerValue <= 0) {
            toast({ variant: 'destructive', title: 'Неверная сумма', description: 'Пожалуйста, введите корректную цену.' });
            return;
        }

        if ((profile?.uzs_coin_balance || 0) < offerValue) {
            toast({ variant: 'destructive', title: 'Недостаточно средств', description: 'У вас не хватает UZS-COIN для этого предложения.' });
            return;
        }

        setIsProcessing(true);
        try {
            const offerData: Omit<Offer, 'id' | 'createdAt'> = {
                listingId: listing.id,
                offererId: currentUser.uid,
                offererNickname: profile?.nickname || 'Аноним',
                offererPhotoURL: profile?.photoURL || null,
                offerAmount: offerValue,
                expiresAt: Timestamp.fromDate(addDays(new Date(), parseInt(durationDays))),
                status: 'pending'
            };
            
            // For now, we only create the offer. We will handle balance deduction later.
            const offersCollectionRef = collection(db, 'market_listings', listing.id, 'offers');
            await addDoc(offersCollectionRef, { ...offerData, createdAt: Timestamp.now() });

            toast({ title: "Предложение отправлено!", description: `Ваше предложение на ${offerValue.toLocaleString()} UZS-COIN отправлено продавцу.` });
            onSuccess();

        } catch (error: any) {
            console.error("Error during making offer:", error);
            toast({ variant: "destructive", title: "Ошибка", description: error.message || "Не удалось отправить предложение." });
        } finally {
            setIsProcessing(false);
        }
    };
    
    if (!listing || !nft || !assets.animationAsset) return null;

    const viewSettings = globalNftSettings?.card;
    const offerValue = parseFloat(offerAmount);
    const feeAmount = feeSettings?.transferFee || 0;
    const sellerReceives = isNaN(offerValue) ? 0 : offerValue - feeAmount;


    const backgroundStyle = assets.backgroundAsset ? {
        backgroundImage: `url("${svgToDataUrl(assets.backgroundAsset.svgCode)}")`,
        backgroundSize: `${viewSettings?.background.scale}%`,
        backgroundPosition: `${viewSettings?.background.translateX}% ${viewSettings?.background.translateY}%`
    } : {};
    
    const cardShadowStyle = viewSettings ? {
        boxShadow: `inset 0px 0px ${viewSettings.card.innerShadowBlur}px rgba(0, 0, 0, ${viewSettings.card.innerShadowOpacity})`,
    } as React.CSSProperties : {};


    return (
         <Sheet open={isOpen} onOpenChange={onOpenChange}>
            <SheetContent side="bottom" className="p-0 rounded-t-lg bg-card border-t border-border/50 flex flex-col">
                <SheetHeader className="p-4 border-b border-border/50">
                    <SheetTitle>Сделать предложение</SheetTitle>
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
                        <p className="text-sm font-medium">Ваша цена</p>
                         <p className="text-xs text-muted-foreground">Текущая цена: {auctionSession.price?.toLocaleString()} UZS-COIN</p>
                        <Input 
                            type="number" 
                            placeholder="Введите сумму предложения" 
                            value={offerAmount}
                            onChange={(e) => {
                                const val = e.target.value;
                                // Allow empty or valid numbers with up to 2 decimal places
                                if (val === '' || /^\d*\.?\d{0,2}$/.test(val)) {
                                    setOfferAmount(val);
                                }
                            }}
                            className="hide-number-arrows"
                        />
                         <div className="text-xs text-muted-foreground h-4">
                            {offerAmount && !isNaN(sellerReceives) && (
                                <span>Продавец получит: {sellerReceives.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})} UZS-COIN</span>
                            )}
                        </div>
                    </div>
                    <div className="space-y-3 pt-2">
                        <p className="text-sm font-medium">Срок действия</p>
                         <Select value={durationDays} onValueChange={setDurationDays}>
                            <SelectTrigger>
                                <SelectValue placeholder="Выберите срок" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="1">1 день</SelectItem>
                                <SelectItem value="3">3 дня</SelectItem>
                                <SelectItem value="5">5 дней</SelectItem>
                                <SelectItem value="7">7 дней</SelectItem>
                                <SelectItem value="14">14 дней</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </div>
                 <SheetFooter className="p-4 border-t border-border/50 bg-card mt-auto">
                    <Button 
                        className="w-full h-12 text-base" 
                        onClick={handleMakeOffer} 
                        disabled={isProcessing || isProfileLoading || isLoadingFees || !offerAmount || parseFloat(offerAmount) <= 0}
                    >
                        {isProcessing ? <Loader2 className="animate-spin" /> : <Send className="w-5 h-5 mr-2"/>}
                        Отправить
                    </Button>
                </SheetFooter>
            </SheetContent>
        </Sheet>
    );
};

export default MakeOfferSheet;
