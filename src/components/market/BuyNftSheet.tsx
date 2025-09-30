'use client';

import React, { useState } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '../ui/button';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase';
import { doc, runTransaction, increment, Timestamp, collection, serverTimestamp, getDoc, addDoc } from 'firebase/firestore';
import type { Listing } from '@/types/market';
import type { UniqueNft, AnimatedAsset, Pattern, Background, NftTransfer } from '@/types/collections';
import { TgsPlayer, PatternRenderer } from '../renderers';
import useGlobalNftAppearance from '@/hooks/useGlobalNftAppearance';
import { Loader2, ShoppingCart, ChevronUp } from 'lucide-react';
import useUserProfile from '@/hooks/use-user-profile';
import { cn } from '@/lib/utils';
import { Skeleton } from '../ui/skeleton';
import useSWR from 'swr';
import { motion, AnimatePresence } from 'framer-motion';


interface BuyNftSheetProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    listing: Listing;
    nft: UniqueNft;
    assets: {
        animationAsset: AnimatedAsset;
        patternAsset: Pattern | null;
        backgroundAsset: Background | null;
    };
    onSuccess: () => void;
}

const svgToDataUrl = (svg: string): string => {
    try {
        if (svg && svg.trim().startsWith('<svg')) {
            return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
        }
        return "";
    } catch (e) {
        return "";
    }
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


const BuyNftSheet: React.FC<BuyNftSheetProps> = ({ isOpen, onOpenChange, listing, nft, assets, onSuccess }) => {
    const { currentUser } = useAuth();
    const { toast } = useToast();
    const [isProcessing, setIsProcessing] = useState(false);
    const { profile, isLoading: isProfileLoading } = useUserProfile(currentUser?.uid);
    const { settings: globalNftSettings, isLoading: isSettingsLoading } = useGlobalNftAppearance();
    const { data: feeSettings, isLoading: isLoadingFees } = useSWR('feeSettings', fetchFeeSettings);
    const [isExpanded, setIsExpanded] = useState(false);

    const priceToPay = listing.type === 'auction' ? listing.buyNowPrice : listing.price;

    const handleBuyNow = async () => {
        if (!currentUser || !listing || !nft || isProcessing || !feeSettings || !priceToPay) return;

        const networkFee = feeSettings.transferFee || 0;
        const totalPrice = priceToPay + networkFee;

        if ((profile?.uzs_coin_balance || 0) < totalPrice) {
            toast({ variant: 'destructive', title: 'Недостаточно средств', description: 'У вас не хватает UZS-COIN для этой покупки.' });
            return;
        }

        setIsProcessing(true);
        try {
            await runTransaction(db, async (transaction) => {
                const listingDocRef = doc(db, 'market_listings', listing.id);
                const sellerDocRef = doc(db, 'users', listing.sellerId);
                const buyerDocRef = doc(db, 'users', currentUser.uid);
                const uniqueNftRef = doc(db, 'uniqueNFTs', listing.instanceId);

                const listingDoc = await transaction.get(listingDocRef);

                if (!listingDoc.exists()) throw new Error("Не удалось найти данные для транзакции.");

                const listingData = listingDoc.data() as Listing;
                if (listingData.status !== 'active') throw new Error("Этот лот больше не доступен.");

                transaction.update(sellerDocRef, { uzs_coin_balance: increment(priceToPay) });
                transaction.update(buyerDocRef, { uzs_coin_balance: increment(-totalPrice) });
                transaction.update(uniqueNftRef, { ownerId: currentUser.uid });
                transaction.update(listingDocRef, { status: 'not-selling', sellerId: currentUser.uid });

                const recipientOwnedNftRef = doc(db, 'users', currentUser.uid, 'ownedNfts', listing.instanceId);
                transaction.set(recipientOwnedNftRef, {
                    instanceId: listing.instanceId,
                    type: 'unique',
                    pinned: false,
                    level: 1,
                    purchasedAt: Timestamp.now(),
                });

                // Add to chart stats subcollection
                const saleStatRef = doc(collection(db, 'market_listings', listing.id, 'stats'));
                transaction.set(saleStatRef, {
                    price: priceToPay,
                    timestamp: serverTimestamp(),
                    userId: currentUser.uid
                });
                
                // Add to history subcollection
                const transferHistoryRef = doc(collection(db, 'market_listings', listing.id, 'history'));
                transaction.set(transferHistoryRef, {
                    instanceId: listing.instanceId,
                    type: 'sold',
                    price: priceToPay,
                    fee: networkFee,
                    currency: 'UZS_COIN',
                    transactionHash: `0x${transferHistoryRef.id}`, // Placeholder
                    senderId: listing.sellerId,
                    recipientId: currentUser.uid,
                    sentAt: serverTimestamp(),
                    comment: `Приобретено за ${listing.type === 'auction' ? 'цену выкупа' : 'фиксированную цену'}.`,
                } as Partial<NftTransfer>);
            });

            toast({ title: "Покупка совершена!", description: `NFT "${nft.name}" скоро появится в вашей коллекции.` });
            onSuccess();

        } catch (error: any) {
            console.error("Error during purchase:", error);
            toast({ variant: "destructive", title: "Ошибка покупки", description: error.message || "Не удалось завершить покупку." });
        } finally {
            setIsProcessing(false);
        }
    };
    
    if (!listing || !nft || !assets.animationAsset || !priceToPay) return null;

    const networkFee = feeSettings?.transferFee || 0;
    const totalPrice = priceToPay + networkFee;
    const viewSettings = globalNftSettings?.modal;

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
                    <SheetTitle>Купить NFT</SheetTitle>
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
                        <AnimatePresence initial={false}>
                        {isExpanded && (
                            <motion.div
                                key="content"
                                initial="collapsed"
                                animate="open"
                                exit="collapsed"
                                variants={{
                                    open: { opacity: 1, height: "auto" },
                                    collapsed: { opacity: 0, height: 0 }
                                }}
                                transition={{ duration: 0.4, ease: [0.04, 0.62, 0.23, 0.98] }}
                                className="overflow-hidden"
                            >
                                <div className="space-y-3 pb-3">
                                    <div className="flex justify-between items-center text-sm">
                                        <p className="text-muted-foreground">Цена NFT</p>
                                        <p className="font-semibold text-foreground">{priceToPay.toLocaleString()} UZS-COIN</p>
                                    </div>
                                    <div className="flex justify-between items-center text-sm">
                                        <p className="text-muted-foreground">Комиссия</p>
                                        <p className="font-semibold text-foreground">{isLoadingFees ? '...' : `${networkFee.toLocaleString()} UZS-COIN`}</p>
                                    </div>
                                </div>
                            </motion.div>
                        )}
                        </AnimatePresence>
                         <button 
                            onClick={() => setIsExpanded(!isExpanded)}
                            className="flex justify-between items-center text-base font-bold border-t border-dashed pt-3 mt-2 w-full"
                         >
                            <p className="text-foreground">Итого к оплате</p>
                            <div className="flex items-center gap-2">
                                <p className="text-primary">{totalPrice.toLocaleString()} UZS-COIN</p>
                                <ChevronUp className={cn("w-5 h-5 text-muted-foreground transition-transform", isExpanded && "rotate-180")}/>
                            </div>
                        </button>
                    </div>
                </div>
                 <div className="p-4 border-t border-border/50 bg-card mt-auto">
                    <Button 
                        className="w-full h-12 text-base" 
                        onClick={handleBuyNow} 
                        disabled={isProcessing || isProfileLoading || isLoadingFees || (profile?.uzs_coin_balance || 0) < totalPrice}
                    >
                        {isProcessing ? <Loader2 className="animate-spin" /> : 
                        <>
                         <ShoppingCart className="w-5 h-5 mr-1.5"/>
                         Купить
                        </>
                        }
                    </Button>
                </div>
            </SheetContent>
        </Sheet>
    );
};

export default BuyNftSheet;
