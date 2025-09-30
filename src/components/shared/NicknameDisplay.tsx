
'use client';

import React, { useState, useEffect, useRef } from 'react';
import useSWR from 'swr';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { cn } from '@/lib/utils';
import { Skeleton } from '../ui/skeleton';
import { CheckCircle2, Coins } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import Lottie from 'lottie-react';
import pako from 'pako';
import Marquee from 'react-fast-marquee';

interface UserData {
    nickname: string;
    isVerified?: boolean;
    role?: 'owner' | 'player';
    premium: {
        expiresAt: any | null; // Firestore Timestamp
        equippedNftInstanceId: string | null;
    };
}

interface NftData {
    animationAssetId: string;
}

interface AssetData {
    tgsUrl: string;
}

interface PremiumConfigData {
    animationUrl: string | null;
}

// --- Fetchers ---
const fetchUserData = async ([_key, userId]: [string, string]): Promise<UserData | null> => {
    if (!userId) return null;
    const userSnap = await getDoc(doc(db, 'users', userId));
    return userSnap.exists() ? userSnap.data() as UserData : null;
};

const fetchEquippedNft = async ([_key, instanceId]: [string, string]): Promise<NftData | null> => {
    if (!instanceId) return null;
    const nftSnap = await getDoc(doc(db, 'uniqueNFTs', instanceId));
    return nftSnap.exists() ? nftSnap.data() as NftData : null;
};

const fetchAnimationAsset = async ([_key, assetId]: [string, string]): Promise<AssetData | null> => {
    if (!assetId) return null;
    const assetSnap = await getDoc(doc(db, 'animated_assets', assetId));
    return assetSnap.exists() ? assetSnap.data() as AssetData : null;
};

const fetchPremiumConfig = async (): Promise<PremiumConfigData | null> => {
    const configSnap = await getDoc(doc(db, 'settings', 'premiumConfig'));
    return configSnap.exists() ? configSnap.data() as PremiumConfigData : null;
};


const TgsPlayer: React.FC<{ dataUrl: string | null; className?: string }> = ({ dataUrl, className }) => {
    const [animationData, setAnimationData] = useState<object | null>(null);
    useEffect(() => {
        if (dataUrl && (dataUrl.startsWith('data:application/gzip;base64,') || dataUrl.startsWith('data:application/octet-stream;base64,'))) {
            try {
                const base64Data = dataUrl.split(',')[1];
                const compressedData = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
                const decompressedData = pako.inflate(compressedData, { to: 'string' });
                setAnimationData(JSON.parse(decompressedData));
            } catch (error) { setAnimationData(null); }
        } else {
            setAnimationData(null);
        }
    }, [dataUrl]);
    if (!animationData) return null;
    return <div className={cn("w-5 h-5", className)}><Lottie animationData={animationData} loop={true} /></div>
};


interface NicknameDisplayProps {
    userId: string;
    className?: string;
    textClassName?: string;
    badgeClassName?: string;
    variant?: 'default' | 'profile';
}

const NicknameDisplay: React.FC<NicknameDisplayProps> = ({ 
    userId, 
    className, 
    textClassName, 
    badgeClassName, 
    variant = 'default' 
}) => {
    const { data: user, isLoading: isUserLoading } = useSWR(userId ? ['user', userId] : null, fetchUserData);
    const { data: equippedNft, isLoading: isNftLoading } = useSWR(user?.premium?.equippedNftInstanceId ? ['equippedNft', user.premium.equippedNftInstanceId] : null, fetchEquippedNft);
    const { data: equippedAsset, isLoading: isAssetLoading } = useSWR(equippedNft?.animationAssetId ? ['animationAsset', equippedNft.animationAssetId] : null, fetchAnimationAsset);
    const { data: premiumConfig, isLoading: isConfigLoading } = useSWR('premiumConfig', fetchPremiumConfig);
    
    const textRef = useRef<HTMLDivElement>(null);
    const [isOverflowing, setIsOverflowing] = useState(false);
    const [isPaused, setIsPaused] = useState(false);


    const maxWidth = variant === 'profile' ? 167 : 100;
    const isLoading = isUserLoading || isNftLoading || isAssetLoading || isConfigLoading;

    useEffect(() => {
        const checkOverflow = () => {
            if (textRef.current) {
                setIsOverflowing(textRef.current.scrollWidth > textRef.current.clientWidth);
            }
        };

        if (!isLoading && user?.nickname) {
            // Check after a short delay to ensure DOM is updated
            const timeoutId = setTimeout(checkOverflow, 50);
            window.addEventListener('resize', checkOverflow);
            
            return () => {
                clearTimeout(timeoutId);
                window.removeEventListener('resize', checkOverflow);
            };
        }
    }, [user?.nickname, isLoading, maxWidth]);
    
    const handleCycleComplete = () => {
        setIsPaused(true);
        setTimeout(() => {
            setIsPaused(false);
        }, 2000);
    };

    if (isLoading) {
        return <Skeleton className="h-5 w-24" />;
    }

    if (!user) {
        return <span className={cn("text-muted-foreground", textClassName)}>Игрок не найден</span>;
    }

    const isPremium = user.premium?.expiresAt && user.premium.expiresAt.toDate() > new Date();
    let premiumBadgeUrl: string | null = null;

    if (isPremium) {
        if (equippedAsset?.tgsUrl) {
            premiumBadgeUrl = equippedAsset.tgsUrl;
        } else if (premiumConfig?.animationUrl) {
            premiumBadgeUrl = premiumConfig.animationUrl;
        }
    }

    const renderVerificationBadge = () => {
        if (!user.isVerified) return null;

        const badgeContent = user.role === 'owner'
            ? { icon: <Coins className={cn("w-4 h-4 text-primary", badgeClassName)} />, text: 'Владелец' }
            : { icon: <CheckCircle2 className={cn("w-4 h-4 text-primary", badgeClassName)} />, text: 'Верифицированный пользователь' };

        return (
            <Popover>
                <PopoverTrigger asChild>
                    <button className="flex-shrink-0">{badgeContent.icon}</button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-2 text-xs">
                    <p>{badgeContent.text}</p>
                </PopoverContent>
            </Popover>
        );
    };

    return (
        <div className={cn("flex items-center gap-1.5 font-semibold", className)}>
            {renderVerificationBadge()}
            
            <div 
                ref={textRef} 
                className="overflow-hidden whitespace-nowrap"
                style={{ maxWidth: `${maxWidth}px` }}
            >
              {isOverflowing ? (
                 <Marquee play={!isPaused} onCycleComplete={handleCycleComplete} gradient={false} speed={20} delay={1}>
                    <p className={cn("mr-4", textClassName)}>{user.nickname}</p>
                 </Marquee>
              ) : (
                <p className={cn(textClassName)}>{user.nickname}</p>
              )}
            </div>

            {premiumBadgeUrl && <TgsPlayer dataUrl={premiumBadgeUrl} className={cn("flex-shrink-0", badgeClassName)} />}
        </div>
    );
};

export default NicknameDisplay;
