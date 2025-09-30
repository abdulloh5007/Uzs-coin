
"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Search, Filter, ShoppingCart } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import { doc, collection, getDocs, runTransaction, increment, serverTimestamp, Timestamp, writeBatch } from 'firebase/firestore';
import Image from 'next/image';
import { Input } from '@/components/ui/input';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
    DropdownMenuCheckboxItem,
} from "@/components/ui/dropdown-menu";
import AppLayout from '@/components/AppLayout';
import { Skeleton } from '@/components/ui/skeleton';
import { useIsMobile } from '@/hooks/use-mobile';
import pako from 'pako';
import Lottie from 'lottie-react';
import NftDetailDialog from '@/components/collections/NftDetailDialog';
import type { NftViewSettings, NftItem, OwnedNft, AnimatedAsset, Pattern, Background, ViewSettingsCollection, PatternInstance, UniqueNft } from '@/types/collections';
import useUserProfile from '@/hooks/use-user-profile';
import useShopItems from '@/hooks/use-shop-items';
import { db } from '@/lib/firebase';
import useSWR from 'swr';
import useGlobalNftAppearance from '@/hooks/useGlobalNftAppearance';
import { initHapticFeedback } from '@telegram-apps/sdk-react';


const svgToDataUrl = (svg: string): string => {
    try {
        if (svg && svg.trim().startsWith('<svg')) {
            return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
        }
        return "";
    } catch (e) {
        console.error("Error converting SVG to data URL", e);
        return "";
    }
}


const TgsPlayer: React.FC<{ dataUrl: string, className?: string, style?: React.CSSProperties }> = ({ dataUrl, className, style }) => {
    const [animationData, setAnimationData] = useState<object | null>(null);
    const lottieRef = useRef<any>(null);
    const [isPlaying, setIsPlaying] = useState(false);

    useEffect(() => {
        if (dataUrl && (dataUrl.startsWith('data:application/gzip;base64,') || dataUrl.startsWith('data:application/octet-stream;base64,'))) {
            try {
                const base64Data = dataUrl.split(',')[1];
                const compressedData = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
                const decompressedData = pako.inflate(compressedData, { to: 'string' });
                const jsonData = JSON.parse(decompressedData);
                setAnimationData(jsonData);
            } catch (error) {
                console.error("Error processing TGS file:", error);
                setAnimationData(null);
            }
        } else {
            setAnimationData(null);
        }
    }, [dataUrl]);

    const playOnce = () => {
        if (!lottieRef.current || isPlaying) return;
        setIsPlaying(true);
        lottieRef.current.stop();
        lottieRef.current.play();
    };

    if (!animationData) {
        return <div className="text-center text-muted-foreground p-4">Загрузка...</div>;
    }

    return (
        <div style={style} className={cn("w-full h-full flex items-center justify-center", className)} onMouseEnter={playOnce}>
            <Lottie lottieRef={lottieRef} animationData={animationData} loop={false} autoplay={false} renderer="canvas" className={cn("w-full h-full object-contain")} onComplete={() => setIsPlaying(false)} />
        </div>
    );
};

const PatternRenderer: React.FC<{ pattern: Pattern; settings: ViewSettingsCollection, background: Background | null }> = ({ pattern, settings, background }) => {
    const [modifiedSvgString, setModifiedSvgString] = useState<string | null>(null);
    
    useEffect(() => {
        if (typeof window === 'undefined' || !pattern?.svgCode) {
            setModifiedSvgString(null);
            return;
        }

        const colorToApply = background?.patternColor;

        if (colorToApply) {
            try {
                const parser = new DOMParser();
                const doc = parser.parseFromString(pattern.svgCode, "image/svg+xml");
                const paths = doc.querySelectorAll('path');
                paths.forEach(p => {
                    p.setAttribute('fill', colorToApply);
                });
                setModifiedSvgString(new XMLSerializer().serializeToString(doc));
            } catch (e) {
                console.error("Error modifying SVG for pattern:", e);
                setModifiedSvgString(pattern.svgCode);
            }
        } else {
            setModifiedSvgString(pattern.svgCode);
        }
    }, [pattern?.svgCode, background?.patternColor]);

    if (!modifiedSvgString || !pattern.instances) return null;

    const instanceElementsString = pattern.instances.map((instance: PatternInstance) => {
        const width = instance.scale * 7.68;
        const height = instance.scale * 7.68;
        return `<image href="${svgToDataUrl(modifiedSvgString)}" x="${instance.positionX - width / 2}" y="${instance.positionY - height / 2}" width="${width}" height="${height}" opacity="${instance.opacity}" transform="rotate(${instance.rotation}, ${instance.positionX}, ${instance.positionY})" />`;
    }).join('');

    const combinedSvg = `<svg viewBox="0 0 768 768" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${instanceElementsString}</svg>`;
    const finalDataUrl = svgToDataUrl(combinedSvg);

    return (
        <div
            className="absolute inset-0 pointer-events-none bg-contain bg-no-repeat bg-center"
            style={{
                backgroundImage: `url("${finalDataUrl}")`,
                transform: `translateX(${settings.pattern.translateX}px) translateY(${settings.pattern.translateY}px) scale(${settings.pattern.scale / 100})`,
                zIndex: 10,
            }}
        />
    );
};

function weightedRandomChoice<T extends { rarityPercent?: number }>(items: T[]): T {
    const totalWeight = items.reduce((sum, item) => sum + (item.rarityPercent || 1), 0);
    let random = Math.random() * totalWeight;
    for (const item of items) {
        random -= (item.rarityPercent || 1);
        if (random <= 0) {
            return item;
        }
    }
    return items[items.length - 1] || items[0]; // Fallback
}

const NftDisplayItem: React.FC<{ nft: NftItem, allAssets: any, onSelect: (nft: NftItem) => void; viewSettings: ViewSettingsCollection | undefined }> = ({ nft, allAssets, onSelect, viewSettings }) => {
    const isSoldOut = nft.edition <= 0;
    const { animation, pattern, background } = allAssets;
    const haptic = initHapticFeedback()

    if (!viewSettings) {
        return (
            <div className="w-full aspect-square">
                <Skeleton className="w-full h-full rounded-xl" />
            </div>
        );
    }

    const backgroundStyle = background ? {
        backgroundImage: `url("${svgToDataUrl(background.svgCode)}")`,
        backgroundSize: `${viewSettings.background.scale}%`,
        backgroundPosition: `${viewSettings.background.translateX}% ${viewSettings.background.translateY}%`
    } : {};

    const cardShadowStyle = {
        boxShadow: `inset 0px 0px ${viewSettings.card.innerShadowBlur}px rgba(0, 0, 0, ${viewSettings.card.innerShadowOpacity})`,
    } as React.CSSProperties;


    return (
        <div className="w-full aspect-square">
            <button onClick={() => { onSelect(nft); haptic.impactOccurred('rigid') }} disabled={isSoldOut}
                className={cn("relative rounded-xl shadow-md flex flex-col items-center justify-center text-center transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-primary w-full h-full group", "bg-card/50 overflow-hidden", isSoldOut && "opacity-50 cursor-not-allowed")}
                style={backgroundStyle}>

                <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 20, ...cardShadowStyle }} />

                {pattern && <PatternRenderer pattern={pattern} settings={viewSettings} background={background} />}

                {animation && (
                    <div className="absolute top-1/2 left-1/2 z-30 flex items-center justify-center transition-transform duration-300 ease-out cursor-pointer"
                        style={{
                            width: `${viewSettings.animation.scale}%`, height: `${viewSettings.animation.scale}%`,
                            transform: `translate(-50%, -50%) translateX(${viewSettings.animation.translateX}px) translateY(${viewSettings.animation.translateY}px)`,
                            filter: 'drop-shadow(0 4px 15px hsl(var(--primary) / 0.4))'
                        }}
                    >
                        <TgsPlayer dataUrl={animation.tgsUrl} />
                    </div>
                )}

                {isSoldOut && (
                    <div className="absolute inset-0 bg-black/50 flex items-center justify-center rounded-xl">
                        <span className="font-semibold text-white px-3 py-1 bg-destructive rounded-full text-sm">Распродано</span>
                    </div>
                )}
            </button>
        </div>
    );
};

export default function NftShopPage() {
    const router = useRouter();
    const { toast } = useToast();
    const { currentUser, loading: authLoading } = useAuth();
    const isMobile = useIsMobile();

    const { profile, mutate: mutateProfile } = useUserProfile(currentUser?.uid);
    const { shopItems, isLoading: isShopLoading, mutate: mutateShopItems } = useShopItems();
    const { settings: globalNftSettings, isLoading: isSettingsLoading } = useGlobalNftAppearance();


    const { data: allAssets, isLoading: isLoadingAssets } = useSWR('allAssets', async () => {
        const [animSnap, patternSnap, bgSnap] = await Promise.all([
            getDocs(collection(db, 'animated_assets')),
            getDocs(collection(db, 'patterns')),
            getDocs(collection(db, 'backgrounds')),
        ]);
        return {
            animations: animSnap.docs.map(d => ({ id: d.id, ...d.data() } as AnimatedAsset)),
            patterns: patternSnap.docs.map(d => ({ id: d.id, ...d.data() } as Pattern)),
            backgrounds: bgSnap.docs.map(d => ({ id: d.id, ...d.data() } as Background)),
        };
    });


    const [selectedNft, setSelectedNft] = useState<NftItem | null>(null);
    const [isBuying, setIsBuying] = useState(false);

    const [searchQuery, setSearchQuery] = useState("");
    const [filterInStock, setFilterInStock] = useState(false);


    useEffect(() => {
        if (!authLoading && !currentUser) {
            router.push('/login');
        }
    }, [currentUser, authLoading, router]);

    const handleBuyNft = async (nft: NftItem) => {
        if (!currentUser || !profile || isBuying || !allAssets) return;

        if (profile.score < nft.price) {
            initHapticFeedback().notificationOccurred('warning') 
            toast({ variant: 'destructive', title: 'Недостаточно монет', description: 'У вас не хватает монет для покупки.' });
            return;
        }
        if (nft.edition <= 0) {
            initHapticFeedback().notificationOccurred('warning') 
            toast({ variant: 'destructive', title: 'Распродано', description: 'Этот предмет закончился.' });
            return;
        }

        setIsBuying(true);
        const nftDocRef = doc(db, 'nfts', nft.docId);
        const userDocRef = doc(db, 'users', currentUser.uid);

        try {
            await runTransaction(db, async (transaction) => {
                const nftDoc = await transaction.get(nftDocRef);
                const userDoc = await transaction.get(userDocRef);
                const uniqueNftsSnap = await getDocs(collection(db, 'uniqueNFTs'));

                if (!nftDoc.exists() || !userDoc.exists()) throw new Error("Документ не найден! Пожалуйста, обновите страницу.");

                const nftData = nftDoc.data();
                const userData = userDoc.data();

                if (nftData.edition <= 0) throw new Error("Этот предмет только что закончился.");
                if ((userData.score || 0) < nftData.price) throw new Error("Недостаточно монет.");

                const copyNumber = nftData.totalEdition ? (nftData.totalEdition - nftData.edition + 1) : null;
                transaction.update(nftDocRef, { edition: increment(-1) });
                transaction.update(userDocRef, { score: increment(-nftData.price), lastUpdated: serverTimestamp() });

                const newOwnedNftRef = doc(collection(db, 'users', currentUser.uid, 'ownedNfts'));
                transaction.set(newOwnedNftRef, {
                    instanceId: newOwnedNftRef.id,
                    nftId: nft.id,
                    type: 'nonunique',
                    purchasedAt: Timestamp.now(),
                    pinned: false,
                    copyNumber: copyNumber,
                    level: 0,
                } as OwnedNft);

                // Pre-generate unique NFT
                const existingCombos = new Set(uniqueNftsSnap.docs.map(d => d.data().name_lowercase));
                const modelsFromSameCollection = allAssets.animations.filter(m => m.collectionName === nftData.name);
                if (modelsFromSameCollection.length === 0) throw new Error("Не найдено других моделей в этой коллекции для улучшения.");

                let selectedModel: AnimatedAsset, selectedBg: Background, selectedPattern: Pattern, generatedCombo: string;
                let attempts = 0;
                const maxAttempts = 50;

                do {
                    selectedModel = weightedRandomChoice(modelsFromSameCollection);
                    selectedBg = weightedRandomChoice(allAssets.backgrounds);
                    selectedPattern = weightedRandomChoice(allAssets.patterns);
                    generatedCombo = `${selectedModel.modelName_lowercase}-${selectedPattern.name_lowercase}-${selectedBg.name_lowercase}`;
                    attempts++;
                    if (attempts > maxAttempts) throw new Error("Не удалось сгенерировать уникальный NFT. Попробуйте позже.");
                } while (existingCombos.has(generatedCombo));

                const uniqueNftDocRef = doc(db, 'uniqueNFTs', newOwnedNftRef.id);
                const uniqueNftData: Omit<UniqueNft, 'upgradedAt'> = {
                    id: newOwnedNftRef.id,
                    ownerId: currentUser.uid,
                    originalNftId: nft.id,
                    copyNumber: copyNumber!,
                    purchasedAt: Timestamp.now(),
                    name: nft.name,
                    name_lowercase: generatedCombo,
                    level: 0,
                    animationAssetId: selectedModel.id,
                    patternAssetId: selectedPattern.id,
                    backgroundAssetId: selectedBg.id,
                };
                transaction.set(uniqueNftDocRef, uniqueNftData);
            });

            await mutateProfile();
            await mutateShopItems(items => items?.map(item => item.id === nft.id ? { ...item, edition: item.edition - 1 } : item) || [], false);

            initHapticFeedback().notificationOccurred('success')
            toast({ title: 'Успешно!', description: `NFT "${nft.name}" добавлен в вашу коллекцию.` });
            setSelectedNft(null);
        } catch (e: any) {
            console.error("Transaction failed: ", e);
            initHapticFeedback().notificationOccurred('error') 
            toast({ variant: 'destructive', title: 'Ошибка покупки', description: e.message || 'Не удалось завершить транзакцию.' });
            await mutateShopItems();
        } finally {
            setIsBuying(false);
        }
    };

    const filteredShopItems = useMemo(() => {
        return (shopItems ?? [])
            .filter((item) =>
                item.name.toLowerCase().includes(searchQuery.toLowerCase())
            )
            .filter((item) => !filterInStock || item.edition > 0);
    }, [shopItems, searchQuery, filterInStock]);

    const getAssetsForNft = useCallback((nft: NftItem) => {
        if (!allAssets) return {};
        return {
            animation: allAssets.animations.find(a => a.id === nft.animationAssetId),
            pattern: allAssets.patterns.find(p => p.id === nft.patternAssetId),
            background: allAssets.backgrounds.find(b => b.id === nft.backgroundAssetId),
        };
    }, [allAssets]);


    const isLoading = authLoading || isShopLoading || isLoadingAssets || isSettingsLoading;

    const selectedNftWithAssets = selectedNft ? { ...selectedNft, ...getAssetsForNft(selectedNft) } : null;

    return (
        <AppLayout activeItem="/mint" contentClassName="text-center h-[1000px]">
            <div className='flex items-center justify-center'>
                <div className="flex justify-center items-center h-10 w-10 rounded-full bg-primary/20">
                    <ShoppingCart className="w-5 h-5 text-primary" />
                </div>
                <h1 className="text-2xl font-bold text-foreground ml-2">Магазин NFT</h1>
            </div>

            <div className="w-full max-w-6xl mx-auto">
                <div className="sticky top-0 z-50 bg-background">
                    <div className="max-w-6xl mx-auto flex sm:flex-row gap-2 w-full py-2">
                        <div className="relative flex-grow">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                            <Input
                                placeholder="Название или коллекция..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="pl-10 w-full"
                            />
                        </div>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="outline" size='icon' className="shrink-0">
                                    <Filter className="h-4 w-4" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent className="w-56">
                                <DropdownMenuLabel>Фильтровать по</DropdownMenuLabel>
                                <DropdownMenuSeparator />
                                <DropdownMenuCheckboxItem checked={filterInStock} onCheckedChange={setFilterInStock}>
                                    Только в наличии
                                </DropdownMenuCheckboxItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </div>

                {isLoading ? (
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 mb-12">
                        {Array.from({ length: 10 }).map((_, i) => (
                             <div key={i} className="w-full aspect-square">
                                <Skeleton className="w-full h-full rounded-xl" />
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 mb-12">
                        {filteredShopItems.length > 0 ? (
                            filteredShopItems.map((nft) => (
                                <NftDisplayItem key={nft.docId} nft={nft} allAssets={getAssetsForNft(nft)} onSelect={setSelectedNft} viewSettings={globalNftSettings?.card} />
                            ))
                        ) : (
                            <p className="text-muted-foreground col-span-full py-10">Ничего не найдено.</p>
                        )}
                    </div>
                )}
            </div>

            <NftDetailDialog
                variant="shop"
                isOpen={!!selectedNft}
                onOpenChange={(isOpen) => !isOpen && setSelectedNft(null)}
                nft={selectedNftWithAssets}
                onBuy={handleBuyNft}
                isBuying={isBuying}
                isMobile={isMobile}
            />
        </AppLayout>
    );
}
