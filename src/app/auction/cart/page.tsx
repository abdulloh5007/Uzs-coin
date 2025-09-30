
'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase';
import { collection, getDocs, query, where, doc, writeBatch, serverTimestamp, runTransaction, increment, updateDoc, arrayRemove } from 'firebase/firestore';
import AppLayout from '@/components/AppLayout';
import { Skeleton } from '@/components/ui/skeleton';
import type { Listing, EnrichedListing, NftData } from '@/types/market';
import { ShoppingCart, X, Coins, Loader2, ArrowLeft, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import Image from 'next/image';
import useSWR from 'swr';
import useUserProfile from '@/hooks/use-user-profile';
import { AnimatePresence, motion } from 'framer-motion';
import { TgsPlayer as GlobalTgsPlayer, PatternRenderer as GlobalPatternRenderer, svgToDataUrl } from '@/components/renderers';
import type { AnimatedAsset, Pattern, Background, ViewSettingsCollection } from '@/types/collections';
import useGlobalNftAppearance from '@/hooks/useGlobalNftAppearance';
import { Card, CardContent } from '@/components/ui/card';

const MAX_CART_ITEMS = 5;

const fetchAllActiveListings = async (): Promise<EnrichedListing[]> => {
    const listingsRef = collection(db, 'market_listings');
    const q = query(listingsRef, where('status', '==', 'active'));
    const listingsSnapshot = await getDocs(q);

    if (listingsSnapshot.empty) return [];

    const listings = listingsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Listing));

    const instanceIds = listings.map(l => l.instanceId);
    if (instanceIds.length === 0) return [];
    
    const uniqueNftsRef = collection(db, 'uniqueNFTs');
    // Firestore 'in' query is limited to 30 elements. If cart can be larger, we need to batch.
    // For now, assuming cart won't exceed 30.
    const uniqueNftsQuery = query(uniqueNftsRef, where('__name__', 'in', instanceIds));
    const uniqueNftsSnapshot = await getDocs(uniqueNftsQuery);
    const nftsMap = new Map<string, NftData>();
    uniqueNftsSnapshot.forEach(doc => {
        const data = doc.data();
        nftsMap.set(doc.id, {
            id: doc.id,
            name: data.name,
            collectionName: data.name, 
            copyNumber: data.copyNumber,
            animationAssetId: data.animationAssetId,
            patternAssetId: data.patternAssetId,
            backgroundAssetId: data.backgroundAssetId,
            contractAddress: "", 
            type: "Spectra",
        });
    });

    const enrichedListings: EnrichedListing[] = [];
    for (const listing of listings) {
        const nftData = nftsMap.get(listing.instanceId);
        if (nftData) {
            enrichedListings.push({ ...listing, nft: nftData });
        }
    }
    
    return enrichedListings;
};

const fetcher = async ([key, id]: [string, string | undefined]): Promise<any> => {
    if (!id) return null;
    const docRef = doc(db, key, id);
    const docSnap = await getDoc(docRef);
    return docSnap.exists() ? { id: docSnap.id, ...docSnap.data() } : null;
};


interface FullEnrichedListing extends EnrichedListing {
    assets: {
        animation: AnimatedAsset | undefined,
        pattern: Pattern | undefined,
        background: Background | undefined,
    }
}

const fetchFeeSettings = async (): Promise<{ transferFee: number }> => {
    const docRef = doc(db, 'settings', 'fees');
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
        const data = docSnap.data();
        return { transferFee: data.transferFee || 0 };
    }
    return { transferFee: 0 };
};

const CartItemRenderer: React.FC<{ item: FullEnrichedListing }> = ({ item }) => {
    const { settings: globalNftSettings, isLoading: isSettingsLoading } = useGlobalNftAppearance();

    if (isSettingsLoading || !globalNftSettings) {
        return <Skeleton className="w-16 h-16 rounded-md flex-shrink-0" />;
    }

    const viewSettings = globalNftSettings.cart; // Use cart settings
    const { animation, pattern, background } = item.assets;

    const backgroundStyle = background ? {
        backgroundImage: `url("${svgToDataUrl(background.svgCode)}")`,
        backgroundSize: `${viewSettings.background.scale}%`,
        backgroundPosition: `${viewSettings.background.translateX}% ${viewSettings.background.translateY}%`
    } : {};
    
    const cardShadowStyle = {
        boxShadow: `inset 0px 0px ${viewSettings.card.innerShadowBlur / 2}px rgba(0, 0, 0, ${viewSettings.card.innerShadowOpacity})`,
    } as React.CSSProperties;

    return (
        <div className="w-16 h-16 rounded-md bg-background flex-shrink-0 relative overflow-hidden" style={backgroundStyle}>
            <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 20, ...cardShadowStyle }} />
             {pattern && <GlobalPatternRenderer pattern={pattern} settings={viewSettings.pattern} background={background} />}
            {animation && <GlobalTgsPlayer nft={{ animationAssetId: animation.id }} viewSettings={viewSettings} />}
        </div>
    );
};

const UZS_COIN_TO_SUM_RATE = 100;

export default function CartPage() {
    const router = useRouter();
    const { toast } = useToast();
    const { currentUser } = useAuth();
    
    const { profile: userProfile, isLoading: isProfileLoading, mutate: mutateProfile } = useUserProfile(currentUser?.uid);
    const { data: allListings, isLoading: areListingsLoading, error } = useSWR('activeListings', fetchAllActiveListings);
    const { data: feeSettings, isLoading: isLoadingFees } = useSWR('feeSettings', fetchFeeSettings);
    
    const [isBuying, setIsBuying] = useState(false);
    const [isEditCart, setIsEditCart] = useState(false);

    const { data: allAssets, isLoading: isLoadingAssets } = useSWR(
        (allListings && userProfile?.cart) ? ['allAssetsForCart', userProfile.cart] : null,
        async ([, cartIds]: [string, string[]]) => {
            if (!allListings || !cartIds || cartIds.length === 0) return { animations: new Map(), patterns: new Map(), backgrounds: new Map() };
            
            const cartSet = new Set(cartIds);
            const relevantListings = allListings.filter(l => cartSet.has(l.id));

            const animIds = new Set(relevantListings.map(l => l.nft.animationAssetId).filter(Boolean));
            const patternIds = new Set(relevantListings.map(l => l.nft.patternAssetId).filter(Boolean));
            const bgIds = new Set(relevantListings.map(l => l.nft.backgroundAssetId).filter(Boolean));

            const fetchData = async (collectionName: string, ids: Set<string>): Promise<Map<string, any>> => {
                const map = new Map();
                if (ids.size === 0) return map;
                // Firestore 'in' query supports up to 30 items. Batching if necessary.
                const idChunks: string[][] = [];
                const allIds = Array.from(ids);
                for (let i = 0; i < allIds.length; i += 30) {
                    idChunks.push(allIds.slice(i, i + 30));
                }

                await Promise.all(idChunks.map(async chunk => {
                    const q = query(collection(db, collectionName), where('__name__', 'in', chunk));
                    const snapshot = await getDocs(q);
                    snapshot.forEach(doc => map.set(doc.id, { id: doc.id, ...doc.data() }));
                }));
                return map;
            };

            const [animations, patterns, backgrounds] = await Promise.all([
                fetchData('animated_assets', animIds),
                fetchData('patterns', patternIds),
                fetchData('backgrounds', bgIds),
            ]);

            return { animations, patterns, backgrounds };
        }
    );

    const cartItems = useMemo<FullEnrichedListing[]>(() => {
        if (!allListings || !userProfile?.cart || !allAssets) return [];
        
        // Create a map for quick lookups
        const listingsMap = new Map(allListings.map(l => [l.id, l]));

        // Iterate over the user's cart to preserve order
        return userProfile.cart
            .map(itemId => {
                const listing = listingsMap.get(itemId);
                if (!listing) return null;

                return {
                    ...listing,
                    assets: {
                        animation: allAssets.animations.get(listing.nft.animationAssetId!),
                        pattern: allAssets.patterns.get(listing.nft.patternAssetId!),
                        background: allAssets.backgrounds.get(listing.nft.backgroundAssetId!),
                    }
                };
            })
            .filter((item): item is FullEnrichedListing => item !== null);

    }, [userProfile?.cart, allListings, allAssets]);

    const cartTotal = useMemo(() => {
        return cartItems.reduce((sum, item) => sum + (item.price || 0), 0);
    }, [cartItems]);

    const handleRemoveItem = async (id: string) => {
        if (!currentUser) return;
        const userDocRef = doc(db, 'users', currentUser.uid);
        await updateDoc(userDocRef, { cart: arrayRemove(id) });
        mutateProfile(prev => prev ? { ...prev, cart: prev.cart.filter(itemId => itemId !== id) } : { cart: [] } as any, false);
    }
    
    const handleClearCart = async () => {
        if (!currentUser) return;
        const userDocRef = doc(db, 'users', currentUser.uid);
        await updateDoc(userDocRef, { cart: [] });
        mutateProfile(prev => prev ? { ...prev, cart: [] } : { cart: [] } as any, false);
    }

    const handleBuyCart = async () => {
        if (!currentUser || !userProfile || isBuying || cartItems.length === 0 || cartItems.length > MAX_CART_ITEMS || !feeSettings) return;
        
        const ownItemInCart = cartItems.find(item => item.sellerId === currentUser.uid);
        if (ownItemInCart) {
            toast({ variant: 'destructive', title: 'Ошибка', description: `Вы не можете купить свой собственный лот "${ownItemInCart.nft.name}".` });
            return;
        }
        
        const feePerItem = feeSettings.transferFee || 0;
        const totalFee = feePerItem * cartItems.length;

        if (userProfile.uzs_coin_balance < cartTotal) {
            toast({ variant: 'destructive', title: 'Недостаточно средств' });
            return;
        }

        setIsBuying(true);
        try {
            await runTransaction(db, async (transaction) => {
                const buyerDocRef = doc(db, "users", currentUser.uid);

                transaction.update(buyerDocRef, { uzs_coin_balance: increment(-cartTotal), cart: [] });

                for (const item of cartItems) {
                    const listingRef = doc(db, 'market_listings', item.id);
                    const sellerRef = doc(db, 'users', item.sellerId);
                    const uniqueNftRef = doc(db, 'uniqueNFTs', item.instanceId);

                    transaction.update(listingRef, { status: 'sold', buyerId: currentUser.uid });
                    transaction.update(sellerRef, { uzs_coin_balance: increment(item.price! - feePerItem) });
                    transaction.update(uniqueNftRef, { ownerId: currentUser.uid });
                    
                    const recipientOwnedNftRef = doc(db, 'users', currentUser.uid, 'ownedNfts', item.instanceId);
                    transaction.set(recipientOwnedNftRef, {
                        instanceId: item.instanceId,
                        type: 'unique',
                        pinned: false,
                        level: 1,
                        purchasedAt: serverTimestamp(),
                    });
                }
            });

            toast({ title: 'Покупка совершена!', description: `${cartItems.length} NFT добавлены в вашу коллекцию.` });
            mutateProfile();
            router.push('/auction');

        } catch (error: any) {
             toast({ variant: 'destructive', title: 'Ошибка покупки', description: error.message || 'Не удалось завершить транзакцию.' });
        } finally {
            setIsBuying(false);
        }
    };
    
    const isLoading = isProfileLoading || areListingsLoading || isLoadingAssets;
    
    return (
        <AppLayout hideBottomNav={true}>
            <div className="flex flex-col h-screen">
                <div className="flex-shrink-0 p-4 flex items-center justify-between">
                    <Button variant="ghost" onClick={() => router.back()} className="-ml-4"><ArrowLeft className="mr-2 h-4 w-4" />Назад</Button>
                    <div className="flex items-center gap-2">
                        {cartItems.length > 0 && (
                            <>
                                <Button variant="outline" size="sm" onClick={handleClearCart}>Очистить всё</Button>
                                <Button variant="ghost" size="sm" onClick={() => setIsEditCart(p => !p)}>{isEditCart ? 'Готово' : 'Изменить'}</Button>
                            </>
                        )}
                    </div>
                </div>
                <div className="flex-1 overflow-y-auto p-4">
                    {isLoading ? (
                        <div className="space-y-3">
                             {Array.from({length: 3}).map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-lg" />)}
                        </div>
                    ) : cartItems.length > 0 ? (
                        <div className="space-y-3">
                        {cartItems.map(item => {
                            const sumPrice = item.price ? (item.price * UZS_COIN_TO_SUM_RATE).toLocaleString(undefined, { maximumFractionDigits: 0 }) : '-';
                            return (
                                <motion.div 
                                    key={item.id} 
                                    layout
                                    initial={{ opacity: 0, y: -20 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, x: -100 }}
                                >
                                    <Card className="overflow-hidden">
                                        <CardContent className="p-3 flex items-center gap-4">
                                            <AnimatePresence>
                                            {isEditCart && (
                                                <motion.div initial={{width: 0, opacity: 0}} animate={{width: 'auto', opacity: 1}} exit={{width: 0, opacity: 0}}>
                                                    <Button variant="destructive" size="icon" className="h-8 w-8" onClick={() => handleRemoveItem(item.id)}><X className="w-4 h-4"/></Button>
                                                </motion.div>
                                            )}
                                            </AnimatePresence>
                                            <CartItemRenderer item={item} />
                                            <div className="flex-1">
                                                <p className="font-semibold text-sm truncate">{item.nft.name} #{item.nft.copyNumber}</p>
                                            </div>
                                            <div className="text-right">
                                                <p className="font-semibold flex items-center justify-end gap-1.5"><Image src="/coin.svg" alt="UZS-COIN" width={12} height={12} />{item.price?.toLocaleString()}</p>
                                                <p className="text-xs text-muted-foreground">≈ {sumPrice} UZS</p>
                                            </div>
                                        </CardContent>
                                    </Card>
                                </motion.div>
                            )
                        })}
                        </div>
                    ) : (
                        <div className="text-center text-muted-foreground py-16">
                            <ShoppingCart className="mx-auto w-12 h-12 mb-4" />
                            <h3 className="font-semibold text-lg">Корзина пуста</h3>
                            <p className="text-sm">Добавьте товары с фиксированной ценой, чтобы купить их.</p>
                        </div>
                    )}
                </div>
                 {cartItems.length > 0 && (
                    <div className="flex-shrink-0 p-4 border-t bg-background flex flex-col gap-2 sticky bottom-0">
                        <div className="flex justify-between items-center font-bold text-lg">
                            <p className="text-foreground">Итого</p>
                            <div className="flex flex-col items-end">
                                <p className="flex items-center gap-1.5">
                                    <Image src="/coin.svg" alt="UZS-COIN" width={16} height={16} />
                                    {cartTotal.toLocaleString()}
                                </p>
                                <p className="text-right text-sm text-muted-foreground font-normal -mt-1">≈ {(cartTotal * UZS_COIN_TO_SUM_RATE).toLocaleString()} UZS</p>
                            </div>
                        </div>

                        <Button className="w-full mt-2" size="lg" disabled={isBuying || isLoadingFees || cartItems.length > MAX_CART_ITEMS} onClick={handleBuyCart}>
                            {isBuying && <Loader2 className="animate-spin mr-2" />}
                            Купить {cartItems.length} NFT
                        </Button>
                         {cartItems.length > MAX_CART_ITEMS && <p className="text-xs text-destructive text-center mt-1">Вы можете купить не более {MAX_CART_ITEMS} NFT за раз.</p>}
                    </div>
                )}
            </div>
        </AppLayout>
    )
}
