
'use client';

import React, { useState, useEffect, useRef } from 'react';
import type { EnrichedListing } from '@/types/market';
import { Card, CardContent } from '@/components/ui/card';
import Image from 'next/image';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import pako from 'pako';
import Lottie, { type LottieRefCurrentProps } from 'lottie-react';
import useGlobalNftAppearance from '@/hooks/useGlobalNftAppearance';
import { Skeleton } from '../ui/skeleton';
import type { NftViewSettings, Pattern, Background, AnimatedAsset, PatternInstance, ViewSettingsCollection, UniqueNft } from '@/types/collections';
import useSWR from 'swr';
import { db } from '@/lib/firebase';
import { collection, getDocs, doc, getDoc } from 'firebase/firestore';
import { CheckCircle2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { TgsPlayer, PatternRenderer, svgToDataUrl } from '@/components/renderers';

const UZS_COIN_TO_SUM_RATE = 100;

const fetcher = async ([key, id]: [string, string | undefined]): Promise<any> => {
    if (!id) return null;
    const docRef = doc(db, key, id);
    const docSnap = await getDoc(docRef);
    return docSnap.exists() ? { id: docSnap.id, ...docSnap.data() } : null;
};


interface ListingCardProps {
  listing: EnrichedListing;
  isSelectionMode?: boolean;
  isSelected?: boolean;
  onSelect?: (id: string) => void;
}

const ListingCard: React.FC<ListingCardProps> = ({ listing, isSelectionMode, isSelected, onSelect }) => {
  const { settings: globalNftSettings, isLoading: isSettingsLoading } = useGlobalNftAppearance();

  const { data: animation } = useSWR(listing.nft.animationAssetId ? ['animated_assets', listing.nft.animationAssetId] : null, fetcher, { revalidateOnFocus: false });
  const { data: pattern } = useSWR(listing.nft.patternAssetId ? ['patterns', listing.nft.patternAssetId] : null, fetcher, { revalidateOnFocus: false });
  const { data: background } = useSWR(listing.nft.backgroundAssetId ? ['backgrounds', listing.nft.backgroundAssetId] : null, fetcher, { revalidateOnFocus: false });
  
  const handleSelect = () => {
    if (onSelect) {
      onSelect(listing.id);
    }
  };
  
  const isNotForSale = listing.status === 'not-selling';
  const cantBeSelected = isSelectionMode && (isNotForSale || listing.activeAuctionSession?.type !== 'fixed');

  let Wrapper: React.ElementType = 'div';
  let wrapperProps: React.HTMLAttributes<HTMLElement> & { href?: string } = {
    className: "block w-full h-full",
  };

  if (isSelectionMode) {
    if (!cantBeSelected) {
      Wrapper = 'button';
      wrapperProps = { onClick: handleSelect, className: "block w-full h-full text-left" };
    }
    // If it can't be selected, Wrapper remains 'div' and is non-interactive.
  } else {
    Wrapper = Link;
    wrapperProps = { href: `/auction/${listing.id}`, className: "block w-full h-full" };
  }


  if (isSettingsLoading || !globalNftSettings) {
    return <Skeleton className="w-full aspect-[4/5] rounded-xl" />;
  }

  const viewSettings = globalNftSettings.card;
  const price = listing.activeAuctionSession?.type === 'auction' ? listing.activeAuctionSession?.currentPrice : listing.activeAuctionSession?.price;
  const sumPrice = price ? (price * UZS_COIN_TO_SUM_RATE).toLocaleString(undefined, {maximumFractionDigits: 0}) : '-';


  const backgroundStyle = background ? {
      backgroundImage: `url("${svgToDataUrl(background.svgCode)}")`,
      backgroundSize: `${viewSettings.background.scale}%`,
      backgroundPosition: `${viewSettings.background.translateX}% ${viewSettings.background.translateY}%`
  } : {};

  const cardShadowStyle = {
      boxShadow: `inset 0px 0px ${viewSettings.card.innerShadowBlur}px rgba(0, 0, 0, ${viewSettings.card.innerShadowOpacity})`,
  } as React.CSSProperties;

  const showHighlight = isSelectionMode && isSelected;

  return (
    <Wrapper {...wrapperProps}>
        <Card 
            className={cn(
                "relative rounded-xl shadow-md flex flex-col text-left transition-all duration-200 w-full h-full bg-card/50 overflow-hidden",
                isSelectionMode && "cursor-pointer",
                showHighlight && "ring-2 ring-primary ring-offset-2 ring-offset-background",
                cantBeSelected && "cursor-not-allowed opacity-60"
            )}
        >
            <div className="relative w-full bg-cover bg-center aspect-square group overflow-hidden" style={backgroundStyle}>
                <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 20, ...cardShadowStyle }} />
                {pattern && <PatternRenderer pattern={pattern} settings={viewSettings.pattern} background={background} />}
                {animation ? (
                    <TgsPlayer nft={{animationAssetId: animation.id}} viewSettings={viewSettings} className="cursor-pointer"/>
                ) : <Skeleton className="w-1/2 h-1/2" /> }
                
                 <AnimatePresence>
                 {showHighlight && (
                    <motion.div 
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="absolute inset-0 bg-primary/30 flex items-center justify-center"
                    >
                        <CheckCircle2 className="w-12 h-12 text-white drop-shadow-lg" />
                    </motion.div>
                )}
                 </AnimatePresence>
            </div>
            <CardContent className="p-2 flex-grow flex flex-col justify-end">
                <div>
                     <p className="text-xs font-semibold truncate text-foreground">{listing.nft.collectionName} #{listing.nft.copyNumber}</p>
                     {listing.status !== 'not-selling' && price != null && price > 0 ? (
                        <>
                            <div className="flex items-baseline gap-1.5 mt-1">
                                <Image src="/coin.svg" alt="UZS" width={14} height={14} />
                                <span className="text-base font-bold text-primary">{price?.toLocaleString()}</span>
                            </div>
                            <p className="text-xs text-muted-foreground -mt-0.5">≈ {sumPrice} UZS</p>
                        </>
                     ) : (
                        <p className="text-xs font-semibold text-muted-foreground mt-1">Не продается</p>
                     )}
                </div>
            </CardContent>
        </Card>
    </Wrapper>
  );
};

export default React.memo(ListingCard);
