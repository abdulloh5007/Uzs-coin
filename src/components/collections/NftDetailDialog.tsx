'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import Image from 'next/image';
import Lottie, { type LottieRefCurrentProps } from 'lottie-react';
import pako from 'pako';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogPortal, DialogOverlay, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { db } from '@/lib/firebase';
import { doc, getDoc, collection, query, where, getDocs, limit, writeBatch, serverTimestamp, setDoc, runTransaction, arrayUnion, increment, Timestamp, deleteField, orderBy, addDoc } from 'firebase/firestore';
import type { OwnedNft, NftTransfer, SelectedNft, NftItem, FoundUser, NftViewSettings, Pattern, Background, AnimatedAsset, PatternInstance, ViewSettingsCollection, UniqueNft } from '@/types/collections';
import { NftType } from '@/data/nft-types';
import {
    ArrowLeft, X, MoreVertical, Pin, PinOff, Landmark, Send, User, CheckCircle2, ShoppingCart, Loader2, Coins, Crown, Wand2, HandCoins, Diamond, GitCompareArrows, Gavel
} from 'lucide-react';
import useUserProfile from '@/hooks/use-user-profile';
import useGlobalNftAppearance from '@/hooks/useGlobalNftAppearance';
import { initHapticFeedback, useInitDataRaw } from '@telegram-apps/sdk-react';
import useSWR from 'swr';
import NicknameDisplay from '../shared/NicknameDisplay';
import { PatternRenderer as GlobalPatternRenderer } from '@/components/renderers';
import type { Listing } from '@/types/market';


const UPGRADE_COST = 500;
const QUICK_SELL_RATIO = 0.9;

// --- SUB-COMPONENTS ---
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

const TgsPlayer: React.FC<{ dataUrl: string; className?: string; style?: React.CSSProperties; lottieRef?: React.RefObject<any>; onClick?: () => void; loop?: boolean, isSpinning?: boolean }> = ({ dataUrl, className, style, loop = false, isSpinning = false }) => {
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
                setAnimationData(null);
            }
        }
    }, [dataUrl]);

    const playOnce = () => {
        if (!lottieRef.current || isPlaying) return;
        setIsPlaying(true);
        lottieRef.current.stop();
        lottieRef.current.play();
    };

    if (!animationData) return <div className="text-center text-muted-foreground p-4">Загрузка...</div>;
    return <div style={style} className={cn("w-full h-full flex items-center justify-center", className, isSpinning && "animate-roulette-spin")} onClick={playOnce}>
        <Lottie
            lottieRef={lottieRef}
            animationData={animationData}
            loop={loop}
            autoplay={loop}
            renderer="canvas"
            className="w-full h-full object-contain"
            onComplete={() => setIsPlaying(false)}
        />
    </div>;
};

const RarityPopover: React.FC<{ percentage: number; itemType: 'модель' | 'узор' | 'фон' }> = ({ percentage, itemType }) => (
    <Popover>
        <PopoverTrigger asChild>
            <span className="font-semibold text-blue-400 cursor-pointer rounded-full px-1 bg-blue-400/10">{percentage}%</span>
        </PopoverTrigger>
        <PopoverContent className="w-auto max-w-xs text-xs p-2">
            Этот {itemType} есть только у {percentage}% таких коллекционных NFT.
        </PopoverContent>
    </Popover>
);


const fetchFeeSettings = async (): Promise<{ transferFee: number }> => {
    const docRef = doc(db, 'settings', 'fees');
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
        const data = docSnap.data();
        return { transferFee: data.transferFee || 2.7 };
    }
    return { transferFee: 2.7 }; // Default fallback
};


const SendView: React.FC<{
    nft: SelectedNft;
    onBack: () => void;
    onClose: () => void;
    currentUser: any;
    mutateCollection: () => void;
}> = ({ nft, onBack, onClose, currentUser, mutateCollection }) => {
    const { toast } = useToast();
    const [searchQuery, setSearchQuery] = useState('');
    const [isSearching, setIsSearching] = useState(false);
    const [searchResults, setSearchResults] = useState<FoundUser[]>([]);
    const [selectedRecipient, setSelectedRecipient] = useState<FoundUser | null>(null);
    const [isSending, setIsSending] = useState(false);
    const [comment, setComment] = useState('');
    const { profile, mutate: mutateProfile } = useUserProfile(currentUser?.uid);
    const { data: feeSettings, isLoading: isLoadingFees } = useSWR('feeSettings', fetchFeeSettings);


    const handleSearchQueryChange = (query: string) => {
        setSearchQuery(query);
        if (!query.trim()) {
            setSearchResults([]);
            setSelectedRecipient(null);
        }
    };

    useEffect(() => {
        if (searchQuery.trim().length >= 2) {
            const searchUsers = async () => {
                setIsSearching(true);
                try {
                    const usersRef = collection(db, 'users');
                    const q = query(
                        usersRef,
                        where('username_lowercase', '>=', `@${searchQuery.toLowerCase()}`),
                        where('username_lowercase', '<=', `@${searchQuery.toLowerCase()}\uf8ff`),
                        limit(5)
                    );
                    const querySnapshot = await getDocs(q);
                    const users: FoundUser[] = [];
                    querySnapshot.forEach(doc => {
                        if (doc.id !== currentUser?.uid) {
                            const data = doc.data();
                            if (data.username && data.nickname) {
                                users.push({
                                    uid: doc.id,
                                    username: data.username,
                                    nickname: data.nickname,
                                    photoURL: data.photoURL || null,
                                    isVerified: data.isVerified || false,
                                });
                            }
                        }
                    });
                    setSearchResults(users);
                } catch (error) {
                    console.error("Error searching users:", error);
                } finally {
                    setIsSearching(false);
                }
            };
            const debounce = setTimeout(searchUsers, 300);
            return () => clearTimeout(debounce);
        } else {
            setSearchResults([]);
        }
    }, [searchQuery, currentUser.uid]);

    const handleSend = async () => {
        if (!currentUser.uid || !selectedRecipient || isSending || !profile || !feeSettings) return;
        
        if (profile.uzs_coin_balance < feeSettings.transferFee) {
            toast({ variant: 'destructive', title: 'Недостаточно средств', description: `Для перевода требуется ${feeSettings.transferFee} UZS-COIN.` });
            return;
        }
        
        setIsSending(true);
        try {
            await runTransaction(db, async (transaction) => {
                const senderOwnedNftRef = doc(db, 'users', currentUser.uid, 'ownedNfts', nft.instanceId);
                const recipientOwnedNftRef = doc(db, 'users', selectedRecipient.uid, 'ownedNfts', nft.instanceId);
                const uniqueNftRef = doc(db, 'uniqueNFTs', nft.instanceId);
                const senderUserRef = doc(db, 'users', currentUser.uid);
                const listingRef = doc(db, 'market_listings', nft.instanceId);

                const senderDocSnap = await transaction.get(senderUserRef);
                if (!senderDocSnap.exists() || (senderDocSnap.data().uzs_coin_balance || 0) < feeSettings.transferFee) {
                    throw new Error("Недостаточно средств для уплаты комиссии.");
                }
                const senderOwnedNftSnap = await transaction.get(senderOwnedNftRef);
                if (!senderOwnedNftSnap.exists()) {
                    throw new Error("Вы больше не владеете этим NFT.");
                }

                // 1. Update sender's profile if NFT was equipped
                if(senderDocSnap.data().premium?.equippedNftInstanceId === nft.instanceId) {
                    transaction.update(senderUserRef, { 'premium.equippedNftInstanceId': null });
                }

                // 2. Charge fee
                transaction.update(senderUserRef, { uzs_coin_balance: increment(-feeSettings.transferFee) });
                
                // 3. Move the owned NFT reference
                transaction.delete(senderOwnedNftRef);
                const { pinned, pinnedAt, ...restOfData } = senderOwnedNftSnap.data();
                transaction.set(recipientOwnedNftRef, { ...restOfData, pinned: false });


                // 4. Update the owner in the global uniqueNFTs and market_listings collections
                transaction.update(uniqueNftRef, { ownerId: selectedRecipient.uid });
                transaction.update(listingRef, { sellerId: selectedRecipient.uid, status: 'not-selling' }); // new owner, reset status
                
                // 5. Create transfer record
                const transferLog: Partial<Omit<NftTransfer, 'id'>> = {
                    instanceId: nft.instanceId,
                    type: 'transferred',
                    price: null,
                    fee: feeSettings.transferFee,
                    currency: 'UZS_COIN',
                    senderId: currentUser.uid,
                    recipientId: selectedRecipient.uid,
                    sentAt: serverTimestamp(),
                    comment: comment.trim() || null,
                };

                const transferDocRef = doc(collection(db, 'nft_transfers'));
                transaction.set(transferDocRef, transferLog);
                const historyDocRef = doc(collection(db, 'market_listings', nft.instanceId, 'history'));
                transaction.set(historyDocRef, transferLog);

            });

            initHapticFeedback().notificationOccurred('success');
            toast({ title: 'Успешно!', description: `NFT "${nft.name}" отправлен.` });
            await mutateProfile();
            await mutateCollection();
            onClose();

        } catch (error: any) {
            initHapticFeedback().notificationOccurred('error');
            toast({ variant: 'destructive', title: 'Ошибка', description: error.message || 'Не удалось отправить NFT.' });
        } finally {
            setIsSending(false);
        }
    };

    return (
        <div className="flex flex-col h-full bg-card">
            <div className="p-4 border-b border-border/50 flex items-center">
                <Button variant="ghost" size="icon" className="mr-2" onClick={onBack}><ArrowLeft className="w-5 h-5" /></Button>
                <h3 className="text-lg font-semibold">Отправить "{nft.name}"</h3>
            </div>
            <div className="p-4 border-b border-border/50">
                {selectedRecipient ? (
                    <Card className="bg-background/50"><CardContent className="p-3 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <Avatar><AvatarImage src={selectedRecipient.photoURL || `https://api.dicebear.com/8.x/bottts/svg?seed=${selectedRecipient.uid}`} /><AvatarFallback>{selectedRecipient.nickname?.charAt(0)}</AvatarFallback></Avatar>
                            <div>
                                <NicknameDisplay userId={selectedRecipient.uid} />
                                <p className="text-sm text-muted-foreground">{selectedRecipient.username}</p>
                            </div>
                        </div>
                        <Button variant="ghost" size="icon" onClick={() => setSelectedRecipient(null)}><X className="w-4 h-4" /></Button>
                    </CardContent></Card>
                ) : (
                    <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">@</span>
                        <Input value={searchQuery} onChange={(e) => handleSearchQueryChange(e.target.value)} placeholder="username" className="pl-7" />
                    </div>
                )}
            </div>
            <div className="flex-1 p-4 overflow-y-auto">
                {selectedRecipient ? (
                    <div className="space-y-4">
                        <div className="space-y-2">
                           <Label htmlFor="comment">Комментарий (необязательно)</Label>
                           <Textarea id="comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={200} />
                           <p className="text-xs text-right text-muted-foreground">{comment.length} / 200</p>
                        </div>
                         <div className="text-sm text-center text-muted-foreground">
                            Комиссия за перевод: <span className="font-bold text-primary">{isLoadingFees ? '...' : feeSettings?.transferFee} UZS-COIN</span>
                        </div>
                    </div>
                ) : isSearching ? (
                    Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-16 bg-muted animate-pulse rounded-md my-2" />)
                ) : searchResults.length > 0 ? (
                    searchResults.map(user => (
                        <Card key={user.uid} className="cursor-pointer hover:bg-accent" onClick={() => setSelectedRecipient(user)}><CardContent className="p-3 flex items-center gap-3">
                            <Avatar><AvatarImage src={user.photoURL || `https://api.dicebear.com/8.x/bottts/svg?seed=${user.uid}`} /><AvatarFallback>{user.nickname?.charAt(0)}</AvatarFallback></Avatar>
                            <div>
                                <NicknameDisplay userId={user.uid} />
                                <p className="text-sm text-muted-foreground">{user.username}</p>
                            </div>
                        </CardContent></Card>
                    ))
                ) : searchQuery.length >= 2 && <p className="text-center text-muted-foreground py-4">Пользователь не найден.</p>}
            </div>
            <div className="p-4 border-t border-border/50 mt-auto">
                <Button className="w-full" onClick={handleSend} disabled={!selectedRecipient || isSending || isLoadingFees}>
                    {isSending ? <Loader2 className="animate-spin mr-2" /> : <Send className="mr-2 w-4 h-4" />}
                    Отправить
                </Button>
            </div>
        </div>
    );
};

const QuickSellView: React.FC<{
    nft: SelectedNft;
    onBack: () => void;
    onClose: () => void;
    currentUser: any;
    mutateProfile: () => void;
    mutateCollection: () => void;
}> = ({ nft, onBack, onClose, currentUser, mutateProfile, mutateCollection }) => {
    const { toast } = useToast();
    const [isSelling, setIsSelling] = useState(false);
    
    const handleQuickSell = async () => {
        if (!currentUser?.uid || !nft || isSelling) return;
        
        setIsSelling(true);
        const sellPrice = Math.floor(nft.price * QUICK_SELL_RATIO);

        try {
             await runTransaction(db, async (transaction) => {
                const userRef = doc(db, 'users', currentUser.uid);
                const ownedNftRef = doc(db, 'users', currentUser.uid, 'ownedNfts', nft.instanceId);
                
                const userSnap = await transaction.get(userRef);
                const ownedNftSnap = await transaction.get(ownedNftRef);

                if (!userSnap.exists() || !ownedNftSnap.exists()) {
                    throw new Error("Не удалось найти данные для продажи.");
                }

                if (userSnap.data().premium?.equippedNftInstanceId === nft.instanceId) {
                    transaction.update(userRef, { 'premium.equippedNftInstanceId': null });
                }

                transaction.update(userRef, { score: increment(sellPrice) });
                transaction.delete(ownedNftRef);
                
                // Also delete from global collections
                if (nft.ownedData?.type === 'unique') {
                    transaction.delete(doc(db, 'uniqueNFTs', nft.instanceId));
                } else {
                    transaction.delete(doc(db, 'nonUniqueNFTs', nft.instanceId));
                }
            });
            
            toast({ title: "NFT продан!", description: `Вы получили ${sellPrice.toLocaleString()} монет.` });
            await mutateProfile();
            await mutateCollection();
            onClose();

        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Ошибка продажи', description: error.message || 'Не удалось продать NFT.' });
        } finally {
            setIsSelling(false);
        }
    };
    
    return (
        <div className="flex flex-col h-full bg-card">
             <div className="p-4 border-b border-border/50 flex items-center">
                <Button variant="ghost" size="icon" className="mr-2" onClick={onBack}><ArrowLeft className="w-5 h-5" /></Button>
                <h3 className="text-lg font-semibold">Быстрая продажа</h3>
            </div>
            <div className="p-4 flex-1 flex flex-col items-center justify-center text-center">
                 <HandCoins className="w-16 h-16 text-primary mb-4"/>
                 <p className="text-muted-foreground">Вы можете продать этот NFT системе за 90% от его первоначальной стоимости в магазине.</p>
                 <Card className="mt-6 bg-input/80 w-full max-w-sm">
                    <CardContent className="p-4">
                        <div className="flex justify-between items-center text-lg">
                            <span className="text-muted-foreground">Вы получите:</span>
                            <span className="font-bold text-primary flex items-center gap-2">
                                <Coins className="w-5 h-5"/>
                                {(nft.price * QUICK_SELL_RATIO).toLocaleString()}
                            </span>
                        </div>
                    </CardContent>
                 </Card>
            </div>
            <div className="p-4 border-t border-border/50 mt-auto">
                 <Button className="w-full" variant="destructive" onClick={handleQuickSell} disabled={isSelling}>
                    {isSelling ? <Loader2 className="animate-spin" /> : 'Продать'}
                </Button>
            </div>
        </div>
    );
};

const UpgradeView: React.FC<{
    onBack: () => void;
    onUpgrade: () => void;
    isUpgrading: boolean;
}> = ({ onBack, onUpgrade, isUpgrading }) => {
    
    const benefits = [
        { icon: Diamond, title: 'Уникальность', description: 'Подарку будут присвоены уникальный номер, модель, фон и узор.' },
        { icon: GitCompareArrows, title: 'Можно передать', description: 'Коллекционный подарок можно отправить любому другу в Telegram.' },
        { icon: Gavel, title: 'Можно продать', description: 'Подарок можно продать или выставить на аукцион' },
    ];

    return (
        <div className="flex flex-col h-full bg-card">
             <div className="p-4 border-b border-border/50 flex items-center">
                <Button variant="ghost" size="icon" className="mr-2" onClick={onBack}><ArrowLeft className="w-5 h-5" /></Button>
                <h3 className="text-lg font-semibold">Улучшить до уникального</h3>
            </div>
            <div className="p-6 flex-1 space-y-6">
                {benefits.map(benefit => (
                    <div key={benefit.title} className="flex items-start gap-4">
                        <div className="p-2 bg-primary/10 rounded-lg mt-1">
                            <benefit.icon className="w-6 h-6 text-primary" />
                        </div>
                        <div>
                            <p className="font-semibold text-foreground">{benefit.title}</p>
                            <p className="text-sm text-muted-foreground">{benefit.description}</p>
                        </div>
                    </div>
                ))}
            </div>
            <div className="p-4 border-t border-border/50 mt-auto">
                 <Button className="w-full h-12 text-base" onClick={onUpgrade} disabled={isUpgrading}>
                    {isUpgrading ? <Loader2 className="animate-spin mr-2" /> : <Wand2 className="mr-2 h-4 w-4" />}
                    {isUpgrading ? 'Улучшение...' : `Улучшить за`}
                    {!isUpgrading && <><Coins className="w-4 h-4 mx-1.5" /> {UPGRADE_COST}</>}
                </Button>
            </div>
        </div>
    );
};


// --- MAIN COMPONENT ---

interface NftDetailDialogProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    nft: (SelectedNft & { animation?: AnimatedAsset; pattern?: Pattern; background?: Background; }) | null;
    variant: 'owned' | 'shop' | 'found' | 'equipped';
    isMobile: boolean;
    owner?: { uid?: string, nickname: string, username?: string, photoURL?: string | null, premiumExpiresAt?: any } | null;
    onPin?: (nft: SelectedNft) => void;
    onEquip?: (nft: SelectedNft) => void;
    currentUser?: any;
    onBuy: (nft: NftItem) => Promise<void>;
    isBuying: boolean;
    mutateProfile: () => void;
    mutateCollection: () => void;
    isPremium: boolean;
}

const NftDetailDialog: React.FC<NftDetailDialogProps> = ({
    isOpen, onOpenChange, nft, variant, isMobile,
    owner, onPin, onEquip, currentUser, onBuy, isBuying,
    mutateProfile, mutateCollection, isPremium
}) => {
    const [view, setView] = useState<'details' | 'send' | 'sell' | 'upgrade'>('details');
    const lottieRef = useRef<LottieRefCurrentProps>(null);
    const router = useRouter();
    const { toast } = useToast();
    const { settings: globalNftSettings, isLoading: isSettingsLoading } = useGlobalNftAppearance();

    const [isUpgradeLoading, setIsUpgradeLoading] = useState(false);

    useEffect(() => {
        if (isOpen) {
            setView('details');
        }
    }, [isOpen]);

    useEffect(() => {
        if (isOpen) {
            const originalOverflow = document.body.style.overflow;
            document.body.style.overflow = 'hidden';
            return () => {
                document.body.style.overflow = originalOverflow;
            };
        }
    }, [isOpen]);

    const handleDragEnd = (event: any, info: any) => {
        if (info.offset.y > 100 && info.velocity.y > 200) {
            onOpenChange(false);
        }
    };

    const handleUpgrade = async () => {
        if (!currentUser?.uid || !nft || isUpgradeLoading) return;

        setIsUpgradeLoading(true);
        try {
            await runTransaction(db, async (transaction) => {
                const userDocRef = doc(db, 'users', currentUser.uid);
                const ownedNftDocRef = doc(db, 'users', currentUser.uid, 'ownedNfts', nft.instanceId);
                const uniqueNftDocRef = doc(db, 'uniqueNFTs', nft.instanceId);
                const listingRef = doc(db, 'market_listings', nft.instanceId);

                const userDoc = await transaction.get(userDocRef);
                if (!userDoc.exists() || (userDoc.data().uzs_coin_balance || 0) < UPGRADE_COST) {
                    initHapticFeedback().notificationOccurred('error');
                    throw new Error("Недостаточно UZS-COIN.");
                }

                // 1. Update user balance
                transaction.update(userDocRef, { uzs_coin_balance: increment(-UPGRADE_COST) });

                // 2. Update uniqueNFTs document
                transaction.update(uniqueNftDocRef, { level: 1, upgradedAt: serverTimestamp() });
                
                // 3. Update the ownedNfts document type
                transaction.update(ownedNftDocRef, { type: 'unique', level: 1 });
                
                const transferLog: Partial<Omit<NftTransfer, 'id'>> = {
                    instanceId: nft.instanceId,
                    type: 'upgraded',
                    price: UPGRADE_COST,
                    fee: 0,
                    currency: 'UZS_COIN',
                    senderId: currentUser.uid,
                    recipientId: currentUser.uid,
                    sentAt: serverTimestamp(),
                    comment: 'NFT был улучшен до уникального.',
                };

                // 4. Create "not-selling" listing with the same ID as instanceId
                const newListingData: Partial<Listing> = {
                    instanceId: nft.instanceId,
                    sellerId: currentUser.uid,
                    type: 'fixed',
                    status: 'not-selling',
                    currency: 'UZS_COIN',
                    price: 0,
                    createdAt: serverTimestamp(),
                };
                transaction.set(listingRef, newListingData);

                // 5. Duplicate log to global and history subcollection
                const transferDocRef = doc(collection(db, 'nft_transfers'));
                transaction.set(transferDocRef, transferLog);
                const historyDocRef = doc(collection(db, 'market_listings', nft.instanceId, 'history'));
                transaction.set(historyDocRef, transferLog);
            });

            toast({ title: 'Успех!', description: 'Ваш NFT был улучшен и стал уникальным!' });
            initHapticFeedback().notificationOccurred('success');

            await mutateProfile();
            await mutateCollection();

            onOpenChange(false);

        } catch (error: any) {
            console.error("Upgrade failed:", error);
            initHapticFeedback().notificationOccurred('error');
            toast({ variant: 'destructive', title: 'Ошибка улучшения', description: error.message || 'Произошла непредвиденная ошибка.' });
        } finally {
            setIsUpgradeLoading(false);
        }
    };


    if (!nft || isSettingsLoading) return null;

    const { animation, pattern, background } = nft;
    const viewSettings = globalNftSettings?.modal;

    if (!viewSettings) return null;

    const backgroundStyle = background ? {
        backgroundImage: `url("${svgToDataUrl(background.svgCode)}")`,
        backgroundSize: `${viewSettings.background.scale}%`,
        backgroundPosition: `${viewSettings.background.translateX}% ${viewSettings.background.translateY}%`
    } : {};

    const cardShadowStyle = {
        boxShadow: `inset 0px 0px ${viewSettings.card.innerShadowBlur}px rgba(0, 0, 0, ${viewSettings.card.innerShadowOpacity})`,
    } as React.CSSProperties;

    const handleEquipClick = () => { if (onEquip) onEquip(nft); };
    const handlePinClick = () => { if (onPin) onPin(nft); };

    const isOwner = currentUser?.uid === owner?.uid;
    const haptic = initHapticFeedback()

    const renderDetails = () => (
        <div className="flex flex-col h-full">
            <div className="relative w-full h-[300px] group/image-area bg-no-repeat bg-cover bg-center flex flex-col justify-end items-center overflow-hidden transition-all duration-100" style={backgroundStyle}>

                <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 20, ...cardShadowStyle }} />

                {pattern && <GlobalPatternRenderer pattern={pattern} settings={viewSettings.pattern} background={background} />}

                {animation && (
                    <TgsPlayer dataUrl={animation.tgsUrl} lottieRef={lottieRef} loop={false} style={{
                        width: `${viewSettings.animation.scale}%`, height: `${viewSettings.animation.scale}%`,
                        position: 'absolute', top: '50%', left: '50%',
                        transform: `translate(-50%, -50%) translateX(${viewSettings.animation.translateX}px) translateY(${viewSettings.animation.translateY}px)`,
                        filter: 'drop-shadow(0 4px 15px hsl(var(--primary) / 0.4))',
                        zIndex: 30,
                    }} />
                )}

                <div className="absolute top-4 right-4 z-40 flex items-center gap-2">
                     {isOwner && nft.ownedData?.type === 'unique' && (
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full bg-black/20 text-white hover:bg-black/30 hover:text-white backdrop-blur-sm"><MoreVertical className="h-5 w-5" /></Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={handlePinClick}>{nft.pinned ? <PinOff className="mr-2 h-4 w-4" /> : <Pin className="mr-2 h-4 w-4" />}<span>{nft.pinned ? 'Открепить' : 'Закрепить'}</span></DropdownMenuItem>
                                <DropdownMenuItem
                                    onClick={() => {
                                        onOpenChange(false);
                                        router.push(`/collections/sell/${nft.instanceId}`);
                                    }}
                                >
                                    <Landmark className="mr-2 h-4 w-4" />
                                    <span>Продать</span>
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )}
                     <Button variant="ghost" size="icon" onClick={() => onOpenChange(false)} className="h-8 w-8 rounded-full bg-black/20 text-white hover:bg-black/30 hover:text-white backdrop-blur-sm"><X className="w-5 w-5" /></Button>
                </div>
                <div className="relative z-10 p-4 w-full bg-gradient-to-t from-black/80 to-transparent pt-12 text-center text-white z-50">
                    <h2 className="text-2xl font-bold text-white z-50">{nft.name}</h2>
                    {variant !== 'shop' && owner && (
                        <>
                            {(nft.copyNumber && (nft.level ?? 0) > 0) ? (
                                <span className="text-sm opacity-80">Коллекционный NFT #{nft.copyNumber}</span>
                            ) : nft.totalEdition && nft.totalEdition > 0 && nft.copyNumber ? (
                                ''
                            ) : null}
                        </>
                    )}
                </div>
            </div>

            <div className="p-4 bg-card flex-1 overflow-y-auto">
                 {isOwner && (variant === 'owned' || variant === 'equipped') && (
                    <div className="grid grid-cols-2 gap-2 mb-4">
                        <Button variant="outline" onClick={handleEquipClick} disabled={!isPremium && !nft.isEquipped}>
                            <Crown className="mr-2 h-4 w-4" /> {nft.isEquipped ? 'Снять' : 'Надеть'}
                        </Button>
                       {nft.ownedData?.type === 'nonunique' && (
                            <Button variant="outline" onClick={() => setView('sell')}>
                                <HandCoins className="mr-2 h-4 w-4" /> Быстро продать
                            </Button>
                        )}
                        {nft.ownedData?.type === 'unique' && (
                            <Button variant="outline" onClick={() => setView('send')}>
                                <Send className="mr-2 h-4 w-4" /> Передать
                            </Button>
                        )}
                    </div>
                )}
                <div className="overflow-hidden rounded-lg border border-border/50 bg-card text-sm text-left">
                    <div className="grid grid-cols-[auto_1fr]">
                        {variant !== 'shop' && owner && (
                            <>
                                <div className="px-4 py-3 font-medium text-muted-foreground bg-muted/30 border-r border-border/50">Владелец</div>
                                <div className="px-4 py-3 flex items-center gap-2 font-semibold text-foreground">
                                    <NicknameDisplay userId={owner.uid!} />
                                    <Avatar className="w-6 h-6"><AvatarImage src={owner?.photoURL || undefined} /><AvatarFallback>{owner?.nickname?.charAt(0) || '?'}</AvatarFallback></Avatar>
                                </div> 
                            </>
                        )}

                        {animation && (
                            <>
                                <div className="px-4 py-3 font-medium text-muted-foreground bg-muted/30 border-r border-t border-border/50">Модель</div>
                                <div className="px-4 py-3 font-semibold border-t border-border/50 flex justify-start gap-2 items-cente rounded-fullr">
                                    <span>{animation?.modelName || '...'}</span>
                                    {animation?.rarityPercent && <RarityPopover percentage={animation.rarityPercent} itemType="модель" />}
                                </div>
                            </>
                        )}

                        {pattern && (
                            <>
                                <div className="px-4 py-3 font-medium text-muted-foreground bg-muted/30 border-r border-t border-border/50">Узор</div>
                                <div className="px-4 py-3 font-semibold border-t border-border/50 flex justify-start gap-2 items-center rounded-full">
                                    <span>{pattern.name}</span>
                                    {pattern.rarityPercent && <RarityPopover percentage={pattern.rarityPercent} itemType="узор" />}
                                </div>
                            </>
                        )}
                        {background && (
                            <>
                                <div className="px-4 py-3 font-medium text-muted-foreground bg-muted/30 border-r border-t border-border/50">Фон</div>
                                <div className="px-4 py-3 font-semibold border-t border-border/50 flex justify-start gap-2 items-center rounded-full">
                                    <span>{background.name}</span>
                                    {background.rarityPercent && <RarityPopover percentage={background.rarityPercent} itemType="фон" />}
                                </div>
                            </>
                        )}

                        {variant !== 'shop' && owner && (
                            <>
                                {(nft.copyNumber && (nft.level ?? 0) > 0) ? (
                                    ''
                                ) : nft.totalEdition && nft.totalEdition > 0 && nft.copyNumber ? (
                                    <>
                                        <div className="px-4 py-3 font-medium text-muted-foreground bg-muted/30 border-r border-border/50">Коллекционный</div>
                                        <div className="px-4 py-3 flex items-center gap-2 font-semibold text-foreground">
                                            <span>1 из {nft.totalEdition}</span>
                                        </div>
                                    </>
                                ) : null}
                            </>
                        )}

                        {variant === 'shop' && (
                            <>
                                <div className="px-4 py-3 font-medium text-muted-foreground bg-muted/30 border-r border-t border-border/50">Осталось</div>
                                <div className={`px-4 py-3 font-semibold border-t border-border/50 ${nft.edition > 10 ? 'text-foreground' : 'text-amber-500'}`}>{nft.edition > 0 ? `${nft.edition.toLocaleString()} из ${nft.totalEdition.toLocaleString()}` : 'Распродано'}</div>
                                <div className="px-4 py-3 font-medium text-muted-foreground bg-muted/30 border-r border-t border-border/50">Цена</div>
                                <div className="px-4 py-3 flex items-center gap-2 font-semibold text-primary border-t border-border/50"><Coins className="w-4 h-4" />{nft.price.toLocaleString()}</div>
                            </>
                        )}
                    </div>
                </div>
            </div>

            <div className="p-4 bg-card border-t border-border/50">
                {variant === 'shop' && (
                    <Button className="w-full h-12 text-base" onClick={() => { onBuy(nft); haptic.notificationOccurred('success') }} disabled={isBuying || (nft.edition <= 0)}>
                        {isBuying ? <Loader2 className="animate-spin mr-2" /> : <ShoppingCart className="mr-2 h-4 w-4" />}
                        {(nft.edition <= 0) ? 'Закончилось' : 'Купить'}
                    </Button>
                )}
                {isOwner && (variant === 'owned' || variant === 'equipped') && nft.ownedData?.type === 'nonunique' ? (
                     <Button className="w-full h-12 text-base" onClick={() => setView('upgrade')}>
                        <Wand2 className="mr-2 h-4 w-4" />
                        Улучшить
                    </Button>
                ) : (variant === 'owned' || variant === 'equipped') && isOwner && nft.level && nft.level > 0 ? (
                     <p className="text-center text-sm text-green-400 font-semibold">Это уникальный NFT</p>
                ) : null}

                {variant === 'found' && (
                    <Button className="w-full h-12 text-base" onClick={() => onOpenChange(false)}>OK</Button>
                )}
            </div>
        </div>
    );
    
    let content;
    switch(view) {
        case 'details': 
            content = renderDetails();
            break;
        case 'send':
            content = <SendView nft={nft} onBack={() => setView('details')} onClose={() => onOpenChange(false)} currentUser={currentUser} mutateCollection={mutateCollection} />;
            break;
        case 'sell':
            content = <QuickSellView nft={nft} onBack={() => setView('details')} onClose={() => onOpenChange(false)} currentUser={currentUser} mutateProfile={mutateProfile} mutateCollection={mutateCollection} />;
            break;
        case 'upgrade':
            content = <UpgradeView onBack={() => setView('details')} onUpgrade={handleUpgrade} isUpgrading={isUpgradeLoading} />;
            break;
        default:
            content = renderDetails();
    }


    if (isMobile) {
        return (
            <AnimatePresence>{isOpen && <>
                <motion.div key="backdrop" className="fixed inset-0 z-50 bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => onOpenChange(false)} />
                <motion.div key="content" drag="y" dragConstraints={{ top: 0, bottom: 500 }} dragElastic={{ top: 0, bottom: 0.5 }} onDragEnd={handleDragEnd} className="fixed bottom-0 left-0 right-0 z-50 max-h-[90vh] w-full flex flex-col rounded-t-2xl overflow-hidden bg-card overflow-y-auto" initial={{ y: "100%" }} animate={{ y: "0%" }} exit={{ y: "100%" }} transition={{ type: "spring", damping: 30, stiffness: 300 }}>
                    <div className="w-full pt-3 pb-2 flex justify-center cursor-grab active:cursor-grabbing flex-shrink-0 bg-card"><div className="w-12 h-1.5 rounded-full bg-muted-foreground/50" /></div>
                    <div className='overflow-y-auto'>
                        {content}
                    </div>
                </motion.div>
            </>}</AnimatePresence>
        );
    }

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogPortal><DialogOverlay />
                <DialogContent className="max-w-md p-0 gap-0 overflow-hidden">
                    <DialogTitle className="sr-only">Детали NFT: {nft.name}</DialogTitle>
                    {content}
                </DialogContent>
            </DialogPortal>
        </Dialog>
    );
};

export default NftDetailDialog;
