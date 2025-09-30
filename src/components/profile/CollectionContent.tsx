
'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { ShoppingCart, Loader2, Pin } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import { motion, AnimatePresence } from 'framer-motion';
import { Skeleton } from '@/components/ui/skeleton';
import Lottie from 'lottie-react';
import pako from 'pako';
import useShopItems from '@/hooks/use-shop-items';
import { useInView } from 'react-intersection-observer';
import type { NftItem, OwnedNft, SelectedNft, ViewSettingsCollection, Pattern, PatternInstance, AnimatedAsset, Background, UniqueNft, NftViewSettings } from '@/types/collections';
import useSWR from 'swr';
import { collection, getDocs, doc, getDoc, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useDynamicRibbonColor } from '@/hooks/use-dynamic-ribbon-color';
import useGlobalNftAppearance from '@/hooks/useGlobalNftAppearance';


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


const TgsPlayer = React.memo(
    ({
        dataUrl,
        className,
        style,
    }: {
        dataUrl: string;
        className?: string;
        style?: React.CSSProperties;
    }) => {
        const [animationData, setAnimationData] = useState<object | null>(null);
        const lottieRef = React.useRef<any>(null);
        const [isPlaying, setIsPlaying] = useState(false);

        useEffect(() => {
            if (dataUrl?.startsWith("data:application/")) {
                try {
                    const base64Data = dataUrl.split(",")[1];
                    const compressed = Uint8Array.from(atob(base64Data), (c) => c.charCodeAt(0));
                    const json = pako.inflate(compressed, { to: "string" });
                    setAnimationData(JSON.parse(json));
                } catch (err) {
                    console.error("TGS parse error:", err);
                }
            }
        }, [dataUrl]);

        const playOnce = () => {
            if (!lottieRef.current || isPlaying) return;
            setIsPlaying(true);
            lottieRef.current.stop();
            lottieRef.current.play();
        };

        if (!animationData) {
            return <div className="w-full h-full bg-muted/20 rounded-lg animate-pulse" />;
        }

        return (
            <div
                style={style}
                className={cn("w-full h-full flex items-center justify-center", className)}
                onMouseEnter={playOnce}
            >
                <Lottie
                    lottieRef={lottieRef}
                    animationData={animationData}
                    loop={false}
                    autoplay={false}
                    renderer="canvas"
                    className="w-full h-full object-contain"
                    onComplete={() => setIsPlaying(false)}
                />
            </div>
        );
    }
);
TgsPlayer.displayName = "TgsPlayer";


const PatternRenderer: React.FC<{ pattern?: Pattern; settings: NftViewSettings, background?: Background | null; }> = ({ pattern, settings, background }) => {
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
    
    if (!modifiedSvgString || !pattern?.instances) return null;
    
    const instanceElementsString = pattern.instances.map((instance: PatternInstance) => {
        const width = instance.scale * 7.68;
        const height = instance.scale * 7.68;
        const svgString = `<image href="${svgToDataUrl(modifiedSvgString)}" x="${instance.positionX - width / 2}" y="${instance.positionY - height / 2}" width="${width}" height="${height}" opacity="${instance.opacity}" transform="rotate(${instance.rotation}, ${instance.positionX}, ${instance.positionY})" />`;
        return svgString;
    }).join('');

    const combinedSvg = `<svg viewBox="0 0 768 768" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${instanceElementsString}</svg>`;
    const finalDataUrl = svgToDataUrl(combinedSvg);

    return (
        <div 
            className="absolute inset-0 pointer-events-none bg-contain bg-no-repeat bg-center" 
            style={{ 
                backgroundImage: `url("${finalDataUrl}")`,
                transform: `translateX(${settings.translateX}px) translateY(${settings.translateY}px) scale(${settings.scale / 100})`,
                zIndex: 10,
            }}
        />
    );
};


interface CollectionContentProps {
    onSelectNft: (nft: SelectedNft) => void;
    isCurrentUser: boolean;
    pageOwnerId: string;
    equippedNftInstanceId?: string | null;
}

const fetchOwnedNfts = async ([_key, userId]: [string, string]): Promise<OwnedNft[]> => {
    const ownedNftsColRef = collection(db, 'users', userId, 'ownedNfts');
    const snapshot = await getDocs(ownedNftsColRef);
    const nfts = snapshot.docs.map(doc => ({ instanceId: doc.id, ...doc.data() } as OwnedNft));
    return nfts;
};


const fetchAllAssets = async () => {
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
};

const fetchUniqueNftsForOwner = async ([_key, userId]: [string, string]): Promise<Record<string, UniqueNft>> => {
    if (!userId) return {};
    const q = query(collection(db, 'uniqueNFTs'), where('ownerId', '==', userId));
    const snapshot = await getDocs(q);
    const uniqueNfts: Record<string, UniqueNft> = {};
    snapshot.forEach(doc => {
        uniqueNfts[doc.id] = { ...doc.data() } as UniqueNft;
    });
    return uniqueNfts;
};


// The actual display component, kept simple and "dumb".
const OwnedNftDisplayItem = React.memo(({ item, onSelectNft, viewSettings }: { item: SelectedNft, onSelectNft: (nft: SelectedNft) => void, viewSettings: ViewSettingsCollection }) => {
    const { ribbonStyle } = useDynamicRibbonColor(item.background?.svgCode);
    
    const backgroundStyle = item.background ? {
        backgroundImage: `url("${svgToDataUrl(item.background.svgCode)}")`,
        backgroundSize: `${viewSettings.background.scale}%`,
        backgroundPosition: `${viewSettings.background.translateX}% ${viewSettings.background.translateY}%`
    } : {};
    
    const cardShadowStyle = {
        boxShadow: `inset 0px 0px ${viewSettings.card.innerShadowBlur}px rgba(0, 0, 0, ${viewSettings.card.innerShadowOpacity})`,
    } as React.CSSProperties;

    return (
        <motion.div
            layoutId={item.instanceId} // Add layoutId for smooth animation
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={{ duration: 0.3, type: "spring" }}
            className="w-full aspect-square"
        >
            <button
                onClick={() => onSelectNft(item)}
                className="relative rounded-xl shadow-md flex flex-col items-center justify-center text-center transition-all duration-200 w-full h-full group bg-card/50 overflow-hidden"
                style={backgroundStyle}
            >
                <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 20, ...cardShadowStyle }} />
                
                {item.pattern && <PatternRenderer pattern={item.pattern} settings={viewSettings.pattern} background={item.background} />}

                {item.animation && (
                    <div className="absolute top-1/2 left-1/2 z-30 flex items-center justify-center transition-transform duration-300 ease-out group-hover/image-area:scale-105 cursor-pointer"
                        style={{
                            width: `${viewSettings.animation.scale}%`, height: `${viewSettings.animation.scale}%`,
                            transform: `translate(-50%, -50%) translateX(${viewSettings.animation.translateX}px) translateY(${viewSettings.animation.translateY}px)`,
                            filter: 'drop-shadow(0 4px 15px hsl(var(--primary) / 0.4))'
                        }}
                    >
                        <TgsPlayer dataUrl={item.animation.tgsUrl} />
                    </div>
                )}
                
                 {item.level && item.level > 0 && item.copyNumber && (
                    <div className="ribbon-wrapper">
                        <div className="ribbon" style={ribbonStyle}>
                            #{item.copyNumber}
                        </div>
                    </div>
                )}


                {item.pinned && (
                    <div className="absolute top-1 left-1 p-1.5 bg-black/50 rounded-full backdrop-blur-sm z-40">
                        <Pin className="w-4 h-4 text-white" />
                    </div>
                )}
            </button>
        </motion.div>
    );
});
OwnedNftDisplayItem.displayName = "OwnedNftDisplayItem";


const CollectionContent: React.FC<CollectionContentProps> = ({
    onSelectNft,
    isCurrentUser,
    pageOwnerId,
    equippedNftInstanceId,
}) => {
    
    const { data: ownedNfts, isLoading: isOwnedNftsLoading } = useSWR(pageOwnerId ? ['ownedNfts', pageOwnerId] : null, fetchOwnedNfts, { revalidateOnFocus: false });
    const { shopItems: allNftDefinitions, isLoading: isDefinitionsLoading } = useShopItems();
    const { data: allAssets, isLoading: isLoadingAssets } = useSWR('allAssets', fetchAllAssets, { revalidateOnFocus: false });
    const { settings: globalNftSettings, isLoading: isSettingsLoading } = useGlobalNftAppearance();
    const { data: uniqueNfts, isLoading: isUniqueNftsLoading } = useSWR(pageOwnerId ? ['uniqueNftsForOwner', pageOwnerId] : null, fetchUniqueNftsForOwner, { revalidateOnFocus: false });

    // The core optimization: Process data once, memoize it, and pass to dumb components.
    const { pinnedNfts, otherNfts } = useMemo(() => {
        if (!ownedNfts || !allNftDefinitions || !allAssets || !globalNftSettings || !uniqueNfts) {
            return { pinnedNfts: [], otherNfts: [] };
        }

        const enriched = ownedNfts.map(ownedNft => {
            let finalNftData: NftItem | undefined;
            let uniqueData: UniqueNft | undefined;
            let animation: AnimatedAsset | undefined;
            let pattern: Pattern | undefined;
            let background: Background | undefined;
            let level: number = ownedNft.level;

            if (ownedNft.type === 'unique') {
                uniqueData = uniqueNfts[ownedNft.instanceId];
                if (uniqueData) {
                    finalNftData = allNftDefinitions.find(def => def.id === uniqueData!.originalNftId);
                    animation = allAssets.animations.find(a => a.id === uniqueData!.animationAssetId);
                    pattern = allAssets.patterns.find(p => p.id === uniqueData!.patternAssetId);
                    background = allAssets.backgrounds.find(b => b.id === uniqueData!.backgroundAssetId);
                }
            } else { // nonunique
                finalNftData = allNftDefinitions.find(item => item.id === ownedNft.nftId);
                if (finalNftData) {
                    animation = allAssets.animations.find(a => a.id === finalNftData!.animationAssetId);
                    pattern = allAssets.patterns.find(p => p.id === finalNftData!.patternAssetId);
                    background = allAssets.backgrounds.find(b => b.id === finalNftData!.backgroundAssetId);
                }
            }

            if (!finalNftData) return null;

            return {
                ...finalNftData,
                uniqueData,
                ownedData: ownedNft,
                instanceId: ownedNft.instanceId,
                purchasedAt: ownedNft.purchasedAt,
                copyNumber: uniqueData?.copyNumber ?? ownedNft.copyNumber,
                pinned: !!ownedNft.pinned,
                isEquipped: equippedNftInstanceId === ownedNft.instanceId,
                level,
                animation,
                pattern,
                background,
            } as SelectedNft;
        }).filter((item): item is SelectedNft => item !== null);

        // Sort and split into two lists
        const pinned = enriched
            .filter(nft => nft.pinned)
            .sort((a, b) => (a.ownedData?.pinnedAt?.toMillis() ?? 0) - (b.ownedData?.pinnedAt?.toMillis() ?? 0));
            
        const others = enriched
            .filter(nft => !nft.pinned)
            .sort((a, b) => {
                const aIsUnique = a.ownedData?.type === 'unique';
                const bIsUnique = b.ownedData?.type === 'unique';

                if (aIsUnique && bIsUnique) {
                    // Both are unique, sort by upgradedAt descending (newest first)
                    return (b.uniqueData?.purchasedAt?.toMillis() ?? 0) - (a.uniqueData?.purchasedAt?.toMillis() ?? 0);
                }
                
                // Both are non-unique, sort by purchasedAt descending (newest first)
                return (b.purchasedAt?.toMillis() ?? 0) - (a.purchasedAt?.toMillis() ?? 0);
            });

        return { pinnedNfts: pinned, otherNfts: others };

    }, [ownedNfts, allNftDefinitions, allAssets, globalNftSettings, uniqueNfts, equippedNftInstanceId]);

    const isLoading = isOwnedNftsLoading || isDefinitionsLoading || isLoadingAssets || isSettingsLoading || isUniqueNftsLoading;
    
    if (isLoading) {
        return (
            <div className="grid grid-cols-3 gap-4 px-2">
                {Array.from({ length: 9 }).map((_, i) => (
                    <Skeleton key={i} className="w-full aspect-square rounded-lg" />
                ))}
            </div>
        );
    }
    
    if (pinnedNfts.length === 0 && otherNfts.length === 0) {
        return (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="col-span-full">
                <div className="flex flex-col items-center justify-center py-10 text-muted-foreground">
                    <ShoppingCart className="w-8 h-8 mb-2" />
                    <p>Коллекция пуста.</p>
                </div>
            </motion.div>
        );
    }

    const renderGrid = (nfts: SelectedNft[]) => (
        <AnimatePresence>
            {nfts.map((item) => (
                <OwnedNftDisplayItem 
                  key={item.instanceId} 
                  item={item}
                  onSelectNft={onSelectNft}
                  viewSettings={globalNftSettings!.collection}
                />
            ))}
        </AnimatePresence>
    );

    return (
        <div className="text-center px-2 space-y-8">
            {pinnedNfts.length > 0 && (
                <div>
                    <h3 className="text-lg font-semibold text-left mb-4 px-2">Закрепленные</h3>
                    <div className="grid grid-cols-3 gap-4">
                        {renderGrid(pinnedNfts)}
                    </div>
                </div>
            )}
            {otherNfts.length > 0 && (
                 <div>
                    {pinnedNfts.length > 0 && <h3 className="text-lg font-semibold text-left mb-4 px-2">Все NFT</h3>}
                    <div className="grid grid-cols-3 gap-4">
                        {renderGrid(otherNfts)}
                    </div>
                </div>
            )}
        </div>
    );
};

export default React.memo(CollectionContent);
