
'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase';
import { collection, getDocs, query, where, doc, writeBatch, serverTimestamp, runTransaction, increment, updateDoc, arrayUnion, arrayRemove, getDoc } from 'firebase/firestore';
import AppLayout from '@/components/AppLayout';
import { Skeleton } from '@/components/ui/skeleton';
import type { Listing, EnrichedListing, NftData, AuctionSession } from '@/types/market';
import { Search, SlidersHorizontal, ChevronsUpDown, SquareCheck, ShoppingCart, X, Coins, Check, Palette, Sparkles, Wand2, Trash2, ArrowUpDown, Diamond, Gavel, Tag, Clock } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetFooter,
  SheetClose,
  SheetTrigger,
} from "@/components/ui/sheet";
import ListingCard from '@/components/market/ListingCard';
import useSWR from 'swr';
import useUserProfile from '@/hooks/use-user-profile';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { User } from 'lucide-react';
import Image from 'next/image';
import { AnimatePresence, motion } from 'framer-motion';
import type { AnimatedAsset, Pattern, Background } from '@/types/collections';
import { svgToDataUrl } from '@/components/renderers';
import { Badge } from '@/components/ui/badge';
import Lottie from 'lottie-react';
import pako from 'pako';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useInView } from 'react-intersection-observer';
import { Loader2 } from 'lucide-react';

const ITEMS_PER_PAGE = 20;
const MAX_CART_ITEMS = 5;

const fetchAllActiveListings = async (): Promise<EnrichedListing[]> => {
    // 1. Fetch all base listings
    const listingsRef = collection(db, 'market_listings');
    const q = query(listingsRef, where('status', 'in', ['active', 'not-selling']));
    const listingsSnapshot = await getDocs(q);
    if (listingsSnapshot.empty) return [];

    const listings = listingsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Listing));

    // 2. Fetch all related UniqueNFTs
    const instanceIds = listings.map(l => l.instanceId);
    const uniqueNftsRef = collection(db, 'uniqueNFTs');
    const uniqueNftsQuery = query(uniqueNftsRef, where('__name__', 'in', instanceIds.length > 0 ? instanceIds : ['_']));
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

    // 3. Fetch active auction sessions for listings that have them
    const auctionSessionPromises = listings
        .filter(l => l.currentAuctionId)
        .map(l => getDoc(doc(db, 'market_listings', l.id, 'auctions', l.currentAuctionId!)));
    
    const auctionSessionSnapshots = await Promise.all(auctionSessionPromises);
    const auctionSessionsMap = new Map<string, AuctionSession>();
    auctionSessionSnapshots.forEach(snap => {
        if (snap.exists()) {
            auctionSessionsMap.set(snap.id, { id: snap.id, ...snap.data() } as AuctionSession);
        }
    });

    // 4. Combine all data
    const enrichedListings: EnrichedListing[] = [];
    for (const listing of listings) {
        const nftData = nftsMap.get(listing.instanceId);
        if (nftData) {
            const activeAuctionSession = listing.currentAuctionId ? auctionSessionsMap.get(listing.currentAuctionId) : undefined;
            enrichedListings.push({ ...listing, nft: nftData, activeAuctionSession });
        }
    }
    
    return enrichedListings;
};


interface CollectionInfo {
    name: string;
    count: number;
    floorPrice: number;
    animationAssetId: string;
}

interface AssetInfo {
    id: string;
    name: string;
    count: number;
    assetData: any; 
}


const TgsPlayer: React.FC<{ dataUrl: string | null; className?: string }> = ({ dataUrl, className }) => {
    const [animationData, setAnimationData] = useState<object | null>(null);

    useEffect(() => {
        if (!dataUrl) {
            setAnimationData(null);
            return;
        }
        if (dataUrl.startsWith('data:application/gzip;base64,') || dataUrl.startsWith('data:application/octet-stream;base64,')) {
            try {
                const base64Data = dataUrl.split(',')[1];
                const compressedData = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
                const decompressedData = pako.inflate(compressedData, { to: 'string' });
                setAnimationData(JSON.parse(decompressedData));
            } catch (error) {
                console.error("Error processing TGS file:", error);
                setAnimationData(null);
            }
        }
    }, [dataUrl]);


    if (!animationData) {
        return <div className="w-full h-full bg-muted animate-pulse rounded-md" />;
    }

    return <div className={className}><Lottie animationData={animationData} loop={false} autoplay={false} /></div>
};

const fetchAllAssets = async (): Promise<{ animations: AnimatedAsset[], patterns: Pattern[], backgrounds: Background[] }> => {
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

const getIconForPattern = (pathData: string | undefined): string => {
    if (!pathData) return "";
    const svg = `<svg width="24" height="24" viewBox="0 0 24 24" fill="hsl(var(--foreground))" xmlns="http://www.w3.org/2000/svg">${pathData}</svg>`;
    return svgToDataUrl(svg);
};

export default function AuctionPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { currentUser, loading: authLoading } = useAuth();
  
  const { profile: userProfile, isLoading: isProfileLoading, mutate: mutateProfile } = useUserProfile(currentUser?.uid);
  const { data: allListings, isLoading, error } = useSWR('activeListings', fetchAllActiveListings);
  const { data: allAssets, isLoading: areAssetsLoading } = useSWR('allAssets', fetchAllAssets);

  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const selectedItems = useMemo(() => new Set(userProfile?.cart || []), [userProfile]);
  
  // Actual filter states
  const [sortOrder, setSortOrder] = useState('createdAt_desc');
  const [listingTypeFilter, setListingTypeFilter] = useState('all');
  const [priceFrom, setPriceFrom] = useState('');
  const [priceTo, setPriceTo] = useState('');
  const [idFrom, setIdFrom] = useState('');
  const [idTo, setIdTo] = useState('');
  const [selectedCollections, setSelectedCollections] = useState<Set<string>>(new Set());
  const [selectedModels, setSelectedModels] = useState<Set<string>>(new Set());
  const [selectedBackgrounds, setSelectedBackgrounds] = useState<Set<string>>(new Set());
  const [selectedPatterns, setSelectedPatterns] = useState<Set<string>>(new Set());

  // Temporary filter states for the sheets
  const [tempSortOrder, setTempSortOrder] = useState(sortOrder);
  const [tempListingTypeFilter, setTempListingTypeFilter] = useState(listingTypeFilter);
  const [tempPriceFrom, setTempPriceFrom] = useState(priceFrom);
  const [tempPriceTo, setTempPriceTo] = useState(priceTo);
  const [tempIdFrom, setTempIdFrom] = useState(idFrom);
  const [tempIdTo, setTempIdTo] = useState(idTo);
  const [tempSelectedCollections, setTempSelectedCollections] = useState(selectedCollections);
  const [tempSelectedModels, setTempSelectedModels] = useState(selectedModels);
  const [tempSelectedBackgrounds, setTempSelectedBackgrounds] = useState(selectedBackgrounds);
  const [tempSelectedPatterns, setTempSelectedPatterns] = useState(selectedPatterns);

  const [isFiltersSheetOpen, setIsFiltersSheetOpen] = useState(false);
  const [isCollectionSheetOpen, setIsCollectionSheetOpen] = useState(false);
  const [isModelSheetOpen, setIsModelSheetOpen] = useState(false);
  const [isBackgroundSheetOpen, setIsBackgroundSheetOpen] = useState(false);
  const [isPatternSheetOpen, setIsPatternSheetOpen] = useState(false);

  const [collectionSearch, setCollectionSearch] = useState('');
  const [modelSearch, setModelSearch] = useState('');
  const [backgroundSearch, setBackgroundSearch] = useState('');
  const [patternSearch, setPatternSearch] = useState('');
  
  const [page, setPage] = useState(1);
  const { ref: loadMoreRef, inView: loadMoreInView } = useInView({ threshold: 0 });

  useEffect(() => {
    if (loadMoreInView) {
      setPage(prev => prev + 1);
    }
  }, [loadMoreInView]);
  
  useEffect(() => {
    setPage(1);
  }, [sortOrder, listingTypeFilter, priceFrom, priceTo, idFrom, idTo, selectedCollections, selectedModels, selectedBackgrounds, selectedPatterns]);

  // Sync temp states with actual states when sheets open
  useEffect(() => {
    if (isFiltersSheetOpen) {
        setTempSortOrder(sortOrder);
        setTempListingTypeFilter(listingTypeFilter);
        setTempPriceFrom(priceFrom);
        setTempPriceTo(priceTo);
        setTempIdFrom(idFrom);
        setTempIdTo(idTo);
    }
    if (isCollectionSheetOpen) setTempSelectedCollections(selectedCollections);
    if (isModelSheetOpen) setTempSelectedModels(selectedModels);
    if (isBackgroundSheetOpen) setTempSelectedBackgrounds(selectedBackgrounds);
    if (isPatternSheetOpen) setTempSelectedPatterns(selectedPatterns);
  }, [isFiltersSheetOpen, isCollectionSheetOpen, isModelSheetOpen, isBackgroundSheetOpen, isPatternSheetOpen, sortOrder, listingTypeFilter, priceFrom, priceTo, idFrom, idTo, selectedCollections, selectedModels, selectedBackgrounds, selectedPatterns]);

  const applyMainFilters = () => {
    setSortOrder(tempSortOrder);
    setListingTypeFilter(tempListingTypeFilter);
    setPriceFrom(tempPriceFrom);
    setPriceTo(tempPriceTo);
    setIdFrom(tempIdFrom);
    setIdTo(tempIdTo);
    setIsFiltersSheetOpen(false);
  };

  const applyCollectionFilters = () => {
    setSelectedCollections(tempSelectedCollections);
    setIsCollectionSheetOpen(false);
  };
  const applyModelFilters = () => {
    setSelectedModels(tempSelectedModels);
    setIsModelSheetOpen(false);
  };
  const applyBackgroundFilters = () => {
    setSelectedBackgrounds(tempSelectedBackgrounds);
    setIsBackgroundSheetOpen(false);
  };
  const applyPatternFilters = () => {
    setSelectedPatterns(tempSelectedPatterns);
    setIsPatternSheetOpen(false);
  };
  
  useEffect(() => {
    if (!authLoading && !currentUser) {
      router.push('/login');
    }
  }, [currentUser, authLoading, router]);
  
    const assetMaps = useMemo(() => {
        if (!allAssets) return { tgsUrls: new Map(), backgroundSvgs: new Map(), patternIcons: new Map() };
        return {
            tgsUrls: new Map(allAssets.animations.map(asset => [asset.id, asset.tgsUrl])),
            backgroundSvgs: new Map(allAssets.backgrounds.map(asset => [asset.id, asset.svgCode])),
            patternIcons: new Map(allAssets.patterns.map(asset => [asset.id, getIconForPattern(asset.iconSvgCode)])),
        }
    }, [allAssets]);


    const { collectionsInfo, modelsInfo, backgroundsInfo, patternsInfo } = useMemo(() => {
        if (!allListings || !allAssets) return { collectionsInfo: [], modelsInfo: [], backgroundsInfo: [], patternsInfo: [] };
        
        const getPrice = (l: EnrichedListing) => l.activeAuctionSession?.type === 'auction' ? l.activeAuctionSession?.currentPrice : l.activeAuctionSession?.price;

        const collectionData: Record<string, { items: EnrichedListing[], animationAssetIds: Set<string> }> = {};
        const modelCounts: Record<string, number> = {};
        const backgroundCounts: Record<string, number> = {};
        const patternCounts: Record<string, number> = {};

        for (const listing of allListings) {
            if (listing.nft) {
                const { collectionName, animationAssetId, backgroundAssetId, patternAssetId } = listing.nft;
                if (collectionName && animationAssetId) {
                    if (!collectionData[collectionName]) {
                        collectionData[collectionName] = { items: [], animationAssetIds: new Set() };
                    }
                    collectionData[collectionName].items.push(listing);
                    collectionData[collectionName].animationAssetIds.add(animationAssetId);
                }
                
                if (animationAssetId) modelCounts[animationAssetId] = (modelCounts[animationAssetId] || 0) + 1;
                if (backgroundAssetId) backgroundCounts[backgroundAssetId] = (backgroundCounts[backgroundAssetId] || 0) + 1;
                if (patternAssetId) patternCounts[patternAssetId] = (patternCounts[patternAssetId] || 0) + 1;
            }
        }
        
        const finalCollectionsInfo = Object.entries(collectionData).map(([name, data]) => {
            const prices = data.items.map(l => getPrice(l)).filter(p => p !== undefined && p > 0) as number[];
            const floorPrice = prices.length > 0 ? Math.min(...prices) : 0;
            const firstAnimId = data.animationAssetIds.values().next().value;
            return {
                name,
                count: data.items.length,
                floorPrice,
                animationAssetId: firstAnimId,
            };
        });

        const createAssetInfo = (assetId: string, count: number, assetList: any[], nameProp: string = 'name') => {
            const assetData = assetList.find(a => a.id === assetId);
            return assetData ? { id: assetId, name: assetData[nameProp], count, assetData } : null;
        };

        return {
            collectionsInfo: finalCollectionsInfo.sort((a,b) => b.count - a.count),
            modelsInfo: Object.entries(modelCounts).map(([id, count]) => createAssetInfo(id, count, allAssets.animations, 'modelName')).filter(Boolean) as AssetInfo[],
            backgroundsInfo: Object.entries(backgroundCounts).map(([id, count]) => createAssetInfo(id, count, allAssets.backgrounds)).filter(Boolean) as AssetInfo[],
            patternsInfo: Object.entries(patternCounts).map(([id, count]) => createAssetInfo(id, count, allAssets.patterns)).filter(Boolean) as AssetInfo[],
        };
    }, [allListings, allAssets]);
    
    const availableModels = useMemo(() => {
        if (!allListings || !allAssets || tempSelectedCollections.size === 0) return [];

        const modelIdCounts: Record<string, number> = {};
        for (const listing of allListings) {
            if (listing.nft && tempSelectedCollections.has(listing.nft.collectionName)) {
                 if (listing.nft.animationAssetId) {
                    modelIdCounts[listing.nft.animationAssetId] = (modelIdCounts[listing.nft.animationAssetId] || 0) + 1;
                }
            }
        }

        return Object.entries(modelIdCounts).map(([id, count]) => {
            const modelData = allAssets.animations.find(a => a.id === id);
            return modelData ? { id, name: modelData.modelName, count, assetData: modelData } : null;
        }).filter(Boolean) as AssetInfo[];

    }, [tempSelectedCollections, allListings, allAssets]);


  const filteredAndSortedListings = useMemo(() => {
    if (!allListings) return [];
    
    let result = allListings;
    const getPrice = (l: EnrichedListing) => l.activeAuctionSession?.type === 'auction' ? l.activeAuctionSession?.currentPrice : l.activeAuctionSession?.price;

    const numPriceFrom = priceFrom ? parseFloat(priceFrom) : null;
    const numPriceTo = priceTo ? parseFloat(priceTo) : null;
    const numIdFrom = idFrom ? parseInt(idFrom, 10) : null;
    const numIdTo = idTo ? parseInt(idTo, 10) : null;
    
     if (listingTypeFilter !== 'all') {
        result = result.filter(l => {
          if (listingTypeFilter === 'not-selling') return l.status === 'not-selling';
          return l.activeAuctionSession?.type === listingTypeFilter && l.status === 'active';
        });
    }
    if (selectedCollections.size > 0) {
        result = result.filter(l => l.nft && selectedCollections.has(l.nft.collectionName));
    }
    if (selectedModels.size > 0) {
        result = result.filter(l => l.nft && selectedModels.has(l.nft.animationAssetId));
    }
    if (selectedBackgrounds.size > 0) {
        result = result.filter(l => l.nft && selectedBackgrounds.has(l.nft.backgroundAssetId!));
    }
    if (selectedPatterns.size > 0) {
        result = result.filter(l => l.nft && selectedPatterns.has(l.nft.patternAssetId!));
    }
    if (numPriceFrom !== null) {
        result = result.filter(l => (getPrice(l) || 0) >= numPriceFrom);
    }
    if (numPriceTo !== null) {
        result = result.filter(l => (getPrice(l) || 0) <= numPriceTo);
    }
    if (numIdFrom !== null) {
        result = result.filter(l => (l.nft.copyNumber || 0) >= numIdFrom);
    }
    if (numIdTo !== null) {
        result = result.filter(l => (l.nft.copyNumber || 0) <= numIdTo);
    }
    
    result.sort((a, b) => {
        switch (sortOrder) {
            case 'price_asc': return (getPrice(a) || Infinity) - (getPrice(b) || Infinity);
            case 'price_desc': return (getPrice(b) || 0) - (getPrice(a) || 0);
            case 'id_asc': return (a.nft.copyNumber || 0) - (b.nft.copyNumber || 0);
            case 'id_desc': return (b.nft.copyNumber || 0) - (a.nft.copyNumber || 0);
            case 'endsAt_asc': return (a.activeAuctionSession?.endsAt as any)?.seconds - (b.activeAuctionSession?.endsAt as any)?.seconds;
            default: // createdAt_desc
                return (b.createdAt as any)?.seconds - (a.createdAt as any)?.seconds;
        }
    });

    return result;
  }, [allListings, sortOrder, selectedCollections, selectedModels, selectedBackgrounds, selectedPatterns, listingTypeFilter, priceFrom, priceTo, idFrom, idTo]);
  
  const handleSelectionToggle = useCallback(async (listingId: string) => {
    if (!currentUser) return;
    const listing = allListings?.find(l => l.id === listingId);
    if (!listing || listing.activeAuctionSession?.type !== 'fixed') {
        toast({ variant: 'destructive', title: 'Ошибка', description: 'В корзину можно добавлять только NFT с фиксированной ценой.' });
        return;
    }

    const newSelection = new Set(userProfile?.cart || []);
    let operation: 'add' | 'remove';

    if (newSelection.has(listingId)) {
        newSelection.delete(listingId);
        operation = 'remove';
    } else {
        if (newSelection.size >= MAX_CART_ITEMS) {
            toast({ variant: 'destructive', title: 'Лимит корзины', description: `Вы не можете добавить более ${MAX_CART_ITEMS} товаров.` });
            return;
        }
        newSelection.add(listingId);
        operation = 'add';
    }

    const userDocRef = doc(db, 'users', currentUser.uid);
    try {
        await updateDoc(userDocRef, {
            cart: operation === 'add' ? arrayUnion(listingId) : arrayRemove(listingId)
        });
        // Optimistically update the local profile state to reflect the change immediately
        mutateProfile(prev => prev ? { ...prev, cart: Array.from(newSelection) } : null, false);
    } catch (e) {
        console.error("Failed to update cart in Firestore", e);
        toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось обновить корзину.' });
        // Re-fetch from server to revert optimistic update
        mutateProfile();
    }
  }, [allListings, toast, currentUser, userProfile, mutateProfile]);
  
    const createToggleHandler = (setter: React.Dispatch<React.SetStateAction<Set<string>>>) => useCallback((itemName: string) => {
        setter(prev => {
            const newSet = new Set(prev);
            if (newSet.has(itemName)) newSet.delete(itemName);
            else newSet.add(itemName);
            return newSet;
        });
    }, []);

    const handleCollectionToggle = createToggleHandler(setTempSelectedCollections);
    const handleModelToggle = createToggleHandler(setTempSelectedModels);
    const handleBackgroundToggle = createToggleHandler(setTempSelectedBackgrounds);
    const handlePatternToggle = createToggleHandler(setTempSelectedPatterns);

    const toggleSelectionMode = useCallback(() => {
        setIsSelectionMode(prev => !prev);
    }, []);

    const isModelFilterDisabled = tempSelectedCollections.size === 0;

    const sortOptions = [
        { value: 'createdAt_desc', label: 'Недавно выставленные' },
        { value: 'price_desc', label: 'Цена: по убыванию' },
        { value: 'price_asc', label: 'Цена: по возрастанию' },
        { value: 'id_desc', label: 'ID: по убыванию' },
        { value: 'id_asc', label: 'ID: по возрастанию' },
        { value: 'endsAt_asc', label: 'Скоро закончатся' }
    ];
    
    const typeOptions = [
      { value: 'all', label: 'Все' },
      { value: 'fixed', label: 'Фикс. цена', disabled: false },
      { value: 'auction', label: 'Аукцион', disabled: false },
      { value: 'not-selling', label: 'Не продается', disabled: false },
    ]

    const activeFilters = useMemo(() => {
        const filters = [];
        if (sortOrder !== 'createdAt_desc') {
            const sortLabel = sortOptions.find(o => o.value === sortOrder)?.label;
            if(sortLabel) filters.push({ type: 'sort', id: sortOrder, name: sortLabel });
        }
        if (listingTypeFilter !== 'all') {
            const typeLabel = typeOptions.find(o => o.value === listingTypeFilter)?.label;
            if(typeLabel) filters.push({ type: 'listingType', id: listingTypeFilter, name: typeLabel });
        }
        if (priceFrom || priceTo) {
            filters.push({ type: 'price', id: 'price', name: `Цена: ${priceFrom || '...'} - ${priceTo || '...'}` });
        }
        if (idFrom || idTo) {
            filters.push({ type: 'id', id: 'id', name: `ID: ${idFrom || '...'} - ${idTo || '...'}` });
        }

        for (const id of selectedCollections) { filters.push({ type: 'collection', id, name: id }); }
        for (const id of selectedModels) {
            const model = modelsInfo.find(m => m.id === id);
            if(model) filters.push({ type: 'model', id, name: model.name });
        }
        for (const id of selectedBackgrounds) {
            const bg = backgroundsInfo.find(b => b.id === id);
            if(bg) filters.push({ type: 'background', id, name: bg.name });
        }
        for (const id of selectedPatterns) {
            const pattern = patternsInfo.find(p => p.id === id);
            if(pattern) filters.push({ type: 'pattern', id, name: pattern.name });
        }
        return filters;
    }, [sortOrder, listingTypeFilter, priceFrom, priceTo, idFrom, idTo, selectedCollections, selectedModels, selectedBackgrounds, selectedPatterns, modelsInfo, backgroundsInfo, patternsInfo, sortOptions, typeOptions]);

    const removeFilter = (type: string, id: string) => {
        switch (type) {
            case 'sort': setSortOrder('createdAt_desc'); break;
            case 'listingType': setListingTypeFilter('all'); break;
            case 'price': setPriceFrom(''); setPriceTo(''); break;
            case 'id': setIdFrom(''); setIdTo(''); break;
            case 'collection': setSelectedCollections(prev => { const next = new Set(prev); next.delete(id); return next; }); break;
            case 'model': setSelectedModels(prev => { const next = new Set(prev); next.delete(id); return next; }); break;
            case 'background': setSelectedBackgrounds(prev => { const next = new Set(prev); next.delete(id); return next; }); break;
            case 'pattern': setSelectedPatterns(prev => { const next = new Set(prev); next.delete(id); return next; }); break;
        }
    };
    
    const resetAllMainFilters = () => {
        setTempSortOrder('createdAt_desc');
        setTempListingTypeFilter('all');
        setTempPriceFrom('');
        setTempPriceTo('');
        setTempIdFrom('');
        setTempIdTo('');
    };
    
    const currentlyVisibleListings = useMemo(() => {
        return filteredAndSortedListings.slice(0, page * ITEMS_PER_PAGE);
    }, [filteredAndSortedListings, page]);

  return (
    <AppLayout activeItem="/auction">
      
        <div className="sticky top-0 bg-background/80 backdrop-blur-sm z-40 -mx-4 px-4 py-2">
             <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                     {isProfileLoading ? (
                        <Skeleton className="w-24 h-8" />
                    ) : userProfile && (
                        <>
                           <Avatar className="w-8 h-8">
                                <AvatarImage src={userProfile.avatarURL || ''} />
                                <AvatarFallback><User className="w-4 h-4"/></AvatarFallback>
                            </Avatar>
                            <div className="flex items-center gap-1 bg-muted/80 px-2 py-1 rounded-md">
                                <Image src="/coin.svg" alt="UZS" width={16} height={16} />
                                <span className="font-semibold text-sm">{userProfile.uzs_coin_balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                            </div>
                        </>
                    )}
                </div>
                <div className="flex items-center gap-2">
                     <Button variant={isSelectionMode ? "secondary" : "ghost"} size="icon" onClick={toggleSelectionMode}>
                        {isSelectionMode ? <X className="w-4 h-4" /> : <SquareCheck className="w-4 h-4"/>}
                    </Button>
                    <Button variant="ghost" size="icon" className="relative" onClick={() => router.push('/auction/cart')}>
                        <ShoppingCart className="w-4 h-4"/>
                        <AnimatePresence>
                        {selectedItems.size > 0 && (
                             <motion.div 
                                initial={{ scale: 0 }}
                                animate={{ scale: 1 }}
                                exit={{ scale: 0 }}
                                className="absolute -top-1 -right-1 bg-primary text-primary-foreground text-xs font-bold rounded-full h-5 w-5 flex items-center justify-center"
                            >
                                {selectedItems.size}
                            </motion.div>
                        )}
                        </AnimatePresence>
                    </Button>
                </div>
            </div>
             <div className="sticky top-[72px] bg-background/80 backdrop-blur-sm z-40 -mx-4 px-4 pt-2">
                <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar">
                    <Sheet open={isFiltersSheetOpen} onOpenChange={setIsFiltersSheetOpen}>
                        <SheetTrigger asChild>
                            <Button variant="outline" size="icon" className="flex-shrink-0"><SlidersHorizontal className="h-4 w-4" /></Button>
                        </SheetTrigger>
                        <SheetContent onOpenAutoFocus={(e) => e.preventDefault()} side="bottom" className="top-[72px] p-4 rounded-t-lg bg-card border-t border-border/50 flex flex-col">
                            <SheetHeader className="mb-2"><SheetTitle>Фильтры</SheetTitle></SheetHeader>
                            <div className="flex-1 overflow-y-auto hide-scrollbar -mx-4 px-4">
                                <Accordion type="multiple" className="w-full">
                                    <AccordionItem value="item-1">
                                         <AccordionTrigger>
                                            <div className="flex flex-1 items-center justify-between">
                                                <div className="flex items-center gap-2"><ArrowUpDown className="w-4 h-4" />Сортировка</div>
                                                <div className="text-sm font-normal text-muted-foreground mr-2">{sortOptions.find(o => o.value === tempSortOrder)?.label}</div>
                                            </div>
                                        </AccordionTrigger>
                                        <AccordionContent>
                                            <RadioGroup value={tempSortOrder} onValueChange={setTempSortOrder} className="pt-2">
                                                {sortOptions.map(opt => (
                                                    <Label key={opt.value} htmlFor={opt.value} className="flex items-center gap-3 p-3 rounded-lg hover:bg-muted cursor-pointer">
                                                        <RadioGroupItem value={opt.value} id={opt.value} />
                                                        {opt.label}
                                                    </Label>
                                                ))}
                                            </RadioGroup>
                                        </AccordionContent>
                                    </AccordionItem>
                                     <AccordionItem value="item-2">
                                         <AccordionTrigger>
                                            <div className="flex flex-1 items-center justify-between">
                                                <div className="flex items-center gap-2"><Diamond className="w-4 h-4" />Криптовалюта</div>
                                                <div className="text-sm font-normal text-muted-foreground mr-2">UZS-COIN</div>
                                            </div>
                                        </AccordionTrigger>
                                        <AccordionContent>
                                           <RadioGroup defaultValue="uzscoin" className="pt-2">
                                                <Label htmlFor="uzscoin" className="flex items-center gap-3 p-3 rounded-lg hover:bg-muted cursor-pointer">
                                                    <RadioGroupItem value="uzscoin" id="uzscoin" />
                                                    <Image src="/coin.svg" alt="UZS-COIN" width={24} height={24} />
                                                    UZS-COIN
                                                </Label>
                                            </RadioGroup>
                                        </AccordionContent>
                                    </AccordionItem>
                                    <AccordionItem value="item-3">
                                        <AccordionTrigger>
                                            <div className="flex flex-1 items-center justify-between">
                                                <div className="flex items-center gap-2"><Gavel className="w-4 h-4" />Тип продажи</div>
                                                <div className="text-sm font-normal text-muted-foreground mr-2">{typeOptions.find(o => o.value === tempListingTypeFilter)?.label}</div>
                                            </div>
                                        </AccordionTrigger>
                                        <AccordionContent>
                                             <RadioGroup value={tempListingTypeFilter} onValueChange={setTempListingTypeFilter} className="pt-2">
                                                {typeOptions.map(opt => (
                                                    <Label key={opt.value} htmlFor={`type-${opt.value}`} className="flex items-center gap-3 p-3 rounded-lg hover:bg-muted cursor-pointer">
                                                        <RadioGroupItem value={opt.value} id={`type-${opt.value}`} disabled={opt.disabled} />{opt.label}
                                                    </Label>
                                                ))}
                                            </RadioGroup>
                                        </AccordionContent>
                                    </AccordionItem>
                                    <AccordionItem value="item-price">
                                        <AccordionTrigger>
                                            <div className="flex flex-1 items-center justify-between">
                                                <div className="flex items-center gap-2"><Coins className="w-4 h-4" />Диапазон цены</div>
                                            </div>
                                        </AccordionTrigger>
                                        <AccordionContent>
                                            <div className="grid grid-cols-2 gap-4 pt-2">
                                                <Input type="number" placeholder="От" value={tempPriceFrom} onChange={e => setTempPriceFrom(e.target.value)} className="hide-number-arrows" />
                                                <Input type="number" placeholder="До" value={tempPriceTo} onChange={e => setTempPriceTo(e.target.value)} className="hide-number-arrows" />
                                            </div>
                                        </AccordionContent>
                                    </AccordionItem>
                                     <AccordionItem value="item-id">
                                        <AccordionTrigger>
                                            <div className="flex flex-1 items-center justify-between">
                                                <div className="flex items-center gap-2"><Tag className="w-4 h-4"/>Диапазон ID</div>
                                            </div>
                                        </AccordionTrigger>
                                        <AccordionContent>
                                             <div className="grid grid-cols-2 gap-4 pt-2">
                                                <Input type="number" placeholder="От" value={tempIdFrom} onChange={e => setTempIdFrom(e.target.value)} className="hide-number-arrows" />
                                                <Input type="number" placeholder="До" value={tempIdTo} onChange={e => setTempIdTo(e.target.value)} className="hide-number-arrows" />
                                            </div>
                                        </AccordionContent>
                                    </AccordionItem>
                                </Accordion>
                            </div>
                            <SheetFooter className="pt-4 mt-auto flex-row gap-2">
                                <Button variant="outline" onClick={resetAllMainFilters} className="w-full">Сбросить</Button>
                                <Button onClick={applyMainFilters} className="w-full">Применить</Button>
                            </SheetFooter>
                        </SheetContent>
                    </Sheet>

                    <Sheet open={isCollectionSheetOpen} onOpenChange={setIsCollectionSheetOpen}>
                         <SheetTrigger asChild>
                            <Button variant="outline" className="flex-shrink-0">Коллекция <ChevronsUpDown className="w-4 h-4 ml-2" /></Button>
                        </SheetTrigger>
                         <SheetContent onOpenAutoFocus={(e) => e.preventDefault()} side="bottom" className="top-[72px] p-4 rounded-t-lg bg-card border-t border-border/50 flex flex-col">
                            <SheetHeader className="mb-2"><SheetTitle>Фильтр по коллекции</SheetTitle></SheetHeader>
                            <div className="pt-2 flex-shrink-0"><div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input placeholder="Название коллекции..." className="pl-10" value={collectionSearch} onChange={(e) => setCollectionSearch(e.target.value)} /></div></div>
                            <div className="flex-1 mt-4 overflow-y-auto hide-scrollbar">
                                {collectionsInfo.length > 0 ? (
                                    <div className="space-y-2">
                                        {collectionsInfo.filter(c => c.name.toLowerCase().includes(collectionSearch.toLowerCase())).map(collection => (
                                            <div key={collection.name} onClick={() => handleCollectionToggle(collection.name)} className="flex items-center justify-between p-2 rounded-lg hover:bg-muted cursor-pointer">
                                                <div className="flex items-center gap-3">
                                                    <div className={`w-6 h-6 rounded-full border-2 ${tempSelectedCollections.has(collection.name) ? 'border-primary bg-primary' : 'border-muted-foreground' } flex items-center justify-center`}>
                                                         {tempSelectedCollections.has(collection.name) && <Check className="w-4 h-4 text-primary-foreground"/>}
                                                    </div>
                                                     <div className="w-12 h-12 rounded-md bg-muted flex items-center justify-center">
                                                         <TgsPlayer dataUrl={assetMaps.tgsUrls.get(collection.animationAssetId) ?? null} className="w-10 h-10"/>
                                                    </div>
                                                    <div>
                                                        <p className="font-semibold">{collection.name}</p>
                                                        <p className="text-xs text-muted-foreground">{collection.count}</p>
                                                    </div>
                                                </div>
                                                 <div className="text-right">
                                                    <p className="font-semibold flex items-center gap-1.5"><Image src="/coin.svg" alt="UZS-COIN" width={12} height={12} />{collection.floorPrice > 0 ? collection.floorPrice.toLocaleString() : '-'}</p>
                                                    <p className="text-xs text-muted-foreground">Флор</p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : <p className="text-muted-foreground text-center py-8">Коллекции не найдены.</p>}
                            </div>
                            <SheetFooter className="pt-4 mt-auto flex-row gap-2">
                                <Button variant="outline" onClick={() => setTempSelectedCollections(new Set())} className="w-full">Сбросить</Button>
                                <Button onClick={applyCollectionFilters} className="w-full">Применить</Button>
                            </SheetFooter>
                        </SheetContent>
                    </Sheet>

                    <Sheet open={isModelSheetOpen} onOpenChange={setIsModelSheetOpen}>
                         <SheetTrigger asChild>
                            <Button variant="outline" disabled={isModelFilterDisabled} className="flex-shrink-0">Модель <ChevronsUpDown className="w-4 h-4 ml-2" /></Button>
                        </SheetTrigger>
                         <SheetContent onOpenAutoFocus={(e) => e.preventDefault()} side="bottom" className="top-[72px] p-4 rounded-t-lg bg-card border-t border-border/50 flex flex-col">
                            <SheetHeader className="mb-2"><SheetTitle>Фильтр по модели</SheetTitle></SheetHeader>
                             <div className="pt-2 flex-shrink-0"><div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input placeholder="Название модели..." className="pl-10" value={modelSearch} onChange={(e) => setModelSearch(e.target.value)} /></div></div>
                            <div className="flex-1 mt-4 overflow-y-auto hide-scrollbar">
                               {availableModels.length > 0 ? (
                                    <div className="space-y-2">
                                        {availableModels.filter(m => m.name.toLowerCase().includes(modelSearch.toLowerCase())).map(model => (
                                            <div key={model.id} onClick={() => handleModelToggle(model.id)} className="flex items-center justify-between p-2 rounded-lg hover:bg-muted cursor-pointer">
                                                <div className="flex items-center gap-3">
                                                     <div className={`w-6 h-6 rounded-full border-2 ${tempSelectedModels.has(model.id) ? 'border-primary bg-primary' : 'border-muted-foreground' } flex items-center justify-center`}>
                                                         {tempSelectedModels.has(model.id) && <Check className="w-4 h-4 text-primary-foreground"/>}
                                                    </div>
                                                    <div className="w-12 h-12 rounded-md bg-muted flex items-center justify-center">
                                                        <TgsPlayer dataUrl={assetMaps.tgsUrls.get(model.id) ?? null} className="w-10 h-10"/>
                                                    </div>
                                                    <p className="font-semibold">{model.name}</p>
                                                </div>
                                                <div className="text-right">
                                                    <p className="font-semibold">{model.count}</p>
                                                     {model.assetData.rarityPercent != null && (
                                                      <p className="text-xs text-muted-foreground">{model.assetData.rarityPercent}%</p>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                               ) : <p className="text-muted-foreground text-center py-8">Сначала выберите коллекцию.</p>}
                            </div>
                            <SheetFooter className="pt-4 mt-auto flex-row gap-2">
                                <Button variant="outline" onClick={() => setTempSelectedModels(new Set())} className="w-full">Сбросить</Button>
                                <Button onClick={applyModelFilters} className="w-full">Применить</Button>
                            </SheetFooter>
                        </SheetContent>
                    </Sheet>

                    <Sheet open={isBackgroundSheetOpen} onOpenChange={setIsBackgroundSheetOpen}>
                         <SheetTrigger asChild>
                            <Button variant="outline" className="flex-shrink-0">Фон <ChevronsUpDown className="w-4 h-4 ml-2" /></Button>
                        </SheetTrigger>
                         <SheetContent onOpenAutoFocus={(e) => e.preventDefault()} side="bottom" className="top-[72px] p-4 rounded-t-lg bg-card border-t border-border/50 flex flex-col">
                            <SheetHeader className="mb-2"><SheetTitle>Фильтр по фону</SheetTitle></SheetHeader>
                             <div className="pt-2 flex-shrink-0"><div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input placeholder="Название фона..." className="pl-10" value={backgroundSearch} onChange={(e) => setBackgroundSearch(e.target.value)} /></div></div>
                            <div className="flex-1 mt-4 overflow-y-auto hide-scrollbar">
                               {backgroundsInfo.length > 0 ? (
                                    <div className="space-y-2">
                                        {backgroundsInfo.filter(b => b.name.toLowerCase().includes(backgroundSearch.toLowerCase())).map(bg => (
                                            <div key={bg.id} onClick={() => handleBackgroundToggle(bg.id)} className="flex items-center justify-between p-2 rounded-lg hover:bg-muted cursor-pointer">
                                                <div className="flex items-center gap-3">
                                                    <div className={`w-6 h-6 rounded-full border-2 ${tempSelectedBackgrounds.has(bg.id) ? 'border-primary bg-primary' : 'border-muted-foreground' } flex items-center justify-center`}>
                                                         {tempSelectedBackgrounds.has(bg.id) && <Check className="w-4 h-4 text-primary-foreground"/>}
                                                    </div>
                                                     <div className="w-12 h-12 rounded-md bg-muted flex items-center justify-center overflow-hidden" style={{ backgroundImage: `url("${svgToDataUrl(bg.assetData.svgCode)}")`, backgroundSize: 'cover' }} />
                                                    <p className="font-semibold">{bg.name}</p>
                                                </div>
                                                <div className="text-right">
                                                    <p className="font-semibold">{bg.count}</p>
                                                     {bg.assetData.rarityPercent != null && (
                                                      <p className="text-xs text-muted-foreground">{bg.assetData.rarityPercent}%</p>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                               ) : <p className="text-muted-foreground text-center py-8">Фоны не найдены.</p>}
                            </div>
                            <SheetFooter className="pt-4 mt-auto flex-row gap-2">
                                <Button variant="outline" onClick={() => setTempSelectedBackgrounds(new Set())} className="w-full">Сбросить</Button>
                                <Button onClick={applyBackgroundFilters} className="w-full">Применить</Button>
                            </SheetFooter>
                        </SheetContent>
                    </Sheet>

                     <Sheet open={isPatternSheetOpen} onOpenChange={setIsPatternSheetOpen}>
                         <SheetTrigger asChild>
                             <Button variant="outline" className="flex-shrink-0">Символ <ChevronsUpDown className="w-4 h-4 ml-2" /></Button>
                         </SheetTrigger>
                         <SheetContent onOpenAutoFocus={(e) => e.preventDefault()} side="bottom" className="top-[72px] p-4 rounded-t-lg bg-card border-t border-border/50 flex flex-col">
                            <SheetHeader className="mb-2"><SheetTitle>Фильтр по символу</SheetTitle></SheetHeader>
                             <div className="pt-2 flex-shrink-0"><div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input placeholder="Название символа..." className="pl-10" value={patternSearch} onChange={(e) => setPatternSearch(e.target.value)} /></div></div>
                            <div className="flex-1 mt-4 overflow-y-auto hide-scrollbar">
                               {patternsInfo.length > 0 ? (
                                    <div className="space-y-2">
                                        {patternsInfo.filter(p => p.name.toLowerCase().includes(patternSearch.toLowerCase())).map(pattern => (
                                            <div key={pattern.id} onClick={() => handlePatternToggle(pattern.id)} className="flex items-center justify-between p-2 rounded-lg hover:bg-muted cursor-pointer">
                                                <div className="flex items-center gap-3">
                                                    <div className={`w-6 h-6 rounded-full border-2 ${tempSelectedPatterns.has(pattern.id) ? 'border-primary bg-primary' : 'border-muted-foreground' } flex items-center justify-center`}>
                                                         {tempSelectedPatterns.has(pattern.id) && <Check className="w-4 h-4 text-primary-foreground"/>}
                                                    </div>
                                                     <div className="w-12 h-12 rounded-md bg-muted flex items-center justify-center">
                                                        <Image src={assetMaps.patternIcons.get(pattern.id) || ""} alt={pattern.name} width={32} height={32} />
                                                     </div>
                                                    <p className="font-semibold">{pattern.name}</p>
                                                </div>
                                                <div className="text-right">
                                                    <p className="font-semibold">{pattern.count}</p>
                                                     {pattern.assetData.rarityPercent != null && (
                                                      <p className="text-xs text-muted-foreground">{pattern.assetData.rarityPercent}%</p>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                               ) : <p className="text-muted-foreground text-center py-8">Символы не найдены.</p>}
                            </div>
                            <SheetFooter className="pt-4 mt-auto flex-row gap-2">
                                <Button variant="outline" onClick={() => setTempSelectedPatterns(new Set())} className="w-full">Сбросить</Button>
                                <Button onClick={applyPatternFilters} className="w-full">Применить</Button>
                            </SheetFooter>
                        </SheetContent>
                    </Sheet>
                </div>
                {activeFilters.length > 0 && (
                     <div className="flex items-center gap-2 pt-4 overflow-x-auto hide-scrollbar">
                        <Button variant="ghost" size="sm" onClick={() => {
                            resetAllMainFilters();
                            applyMainFilters();
                            setSelectedCollections(new Set());
                            setSelectedModels(new Set());
                            setSelectedBackgrounds(new Set());
                            setSelectedPatterns(new Set());
                        }} className="text-muted-foreground hover:text-foreground flex-shrink-0">
                            <Trash2 className="w-4 h-4 mr-2" /> Сбросить фильтры
                        </Button>
                        {activeFilters.map(filter => (
                            <Badge key={filter.id} variant="secondary" className="pl-3 pr-2 py-1 text-sm flex-shrink-0">
                                {filter.name}
                                <button onClick={() => removeFilter(filter.type, filter.id)} className="ml-2 rounded-full hover:bg-background/50 p-0.5">
                                    <X className="w-3 h-3"/>
                                </button>
                            </Badge>
                        ))}
                    </div>
                )}
            </div>
        </div>

      <div className="flex flex-col lg:flex-row gap-8 pt-4">
        <div className="flex-1">
            {isLoading ? (
              <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {Array.from({ length: 8 }).map((_, i) => (
                  <Skeleton key={i} className="w-full aspect-[4/5] rounded-xl" />
                ))}
              </div>
            ) : filteredAndSortedListings.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {currentlyVisibleListings.map((listing, index) => (
                   <ListingCard 
                    key={listing.id} 
                    listing={listing}
                    isSelectionMode={isSelectionMode}
                    isSelected={selectedItems.has(listing.id)}
                    onSelect={handleSelectionToggle}
                  />
                ))}
                {filteredAndSortedListings.length > currentlyVisibleListings.length && (
                    <div ref={loadMoreRef} className="col-span-full h-10 flex items-center justify-center">
                        <Loader2 className="w-6 h-6 animate-spin text-primary"/>
                    </div>
                )}
              </div>
            ) : (
              <div className="w-full text-center py-16 bg-card/50 rounded-lg">
                <p className="text-muted-foreground text-lg font-semibold">Лоты не найдены</p>
                <p className="text-sm text-muted-foreground">Попробуйте изменить фильтры.</p>
              </div>
            )}
        </div>
      </div>
    </AppLayout>
  );
}
