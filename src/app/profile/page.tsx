
'use client';

import React, { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { User, Coins, Sparkles, Trophy, Edit, Info, Camera, CheckCircle2, Shield, Landmark, Crown, Pin, ArrowLeft, LayoutGrid, Users, Bot, MousePointerClick, ClockIcon, CalendarDays, ArrowRight, X, BarChartHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import LeaderboardModal from '@/components/profile/LeaderboardModal';
import type { Player } from '@/components/profile/LeaderboardModal';
import { getLeagueInfo } from '@/lib/leagues';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { auth, db } from '@/lib/firebase';
import { updateProfile } from 'firebase/auth';
import { doc, getDoc, collection, query, orderBy, limit, getDocs, where, setDoc, Timestamp, updateDoc, serverTimestamp, deleteField } from 'firebase/firestore';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { Label } from '@/components/ui/label';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import AppLayout from '@/components/AppLayout';
import { Skeleton } from '@/components/ui/skeleton';
import AvatarCropperDialog from '@/components/profile/AvatarCropperDialog';
import LightGallery from 'lightgallery/react';
import 'lightgallery/css/lightgallery.css';
import 'lightgallery/css/lg-zoom.css';
import lgZoom from 'lightgallery/plugins/zoom';
import NftDetailDialog from '@/components/collections/NftDetailDialog';
import type { NftItem, OwnedNft, SelectedNft, UniqueNft, AnimatedAsset, Pattern, Background } from '@/types/collections';
import { useIsMobile } from '@/hooks/use-mobile';
import Lottie from 'lottie-react';
import pako from 'pako';
import { Textarea } from '@/components/ui/textarea';
import UsernameDialog from '@/components/profile/UsernameDialog';
import useUserProfile, { type ProfileData } from '@/hooks/use-user-profile';
import NextImage from 'next/image';
import ProfileSheetManager from '@/components/profile/ProfileSheetManager';
import useSWR, { useSWRConfig } from 'swr';
import { initHapticFeedback, useHapticFeedback } from '@telegram-apps/sdk-react';
import NicknameDisplay from '@/components/shared/NicknameDisplay';


const TgsPlayer: React.FC<{ dataUrl: string, className?: string, onClick?: () => void }> = ({ dataUrl, className, onClick }) => {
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

    if (!animationData) return <Skeleton className={cn("w-8 h-8 rounded-full", className)} />;
    return <div className={cn("w-8 h-8 cursor-pointer", className)} onClick={onClick}><Lottie animationData={animationData} loop={true} /></div>;
};

// This new fetcher is more robust. It fetches all necessary data in one go.
const fetchEquippedNftDefinition = async ([_key, instanceId, userId]: [string, string, string]): Promise<(NftItem & { uniqueData?: UniqueNft, ownedData?: OwnedNft }) | null> => {
    if (!instanceId || !userId) return null;

    try {
        const ownedNftDocRef = doc(db, 'users', userId, 'ownedNfts', instanceId);
        const ownedNftSnap = await getDoc(ownedNftDocRef);
        if (!ownedNftSnap.exists()) return null;
        
        const ownedData = ownedNftSnap.data() as OwnedNft;
        let baseNftId: string | undefined;
        let uniqueData: UniqueNft | undefined;

        if (ownedData.type === 'unique') {
            const uniqueNftRef = doc(db, 'uniqueNFTs', instanceId);
            const uniqueNftSnap = await getDoc(uniqueNftRef);
            if (uniqueNftSnap.exists()) {
                uniqueData = uniqueNftSnap.data() as UniqueNft;
                baseNftId = uniqueData.originalNftId;
            } else { return null; }
        } else { // nonunique
            baseNftId = ownedData.nftId;
        }
        
        if (!baseNftId) return null;
        
        const q = query(collection(db, 'nfts'), where('id', '==', baseNftId), limit(1));
        const querySnapshot = await getDocs(q);

        if (!querySnapshot.empty) {
            const nftDoc = querySnapshot.docs[0];
            const baseData = nftDoc.data();
            
            const finalData = { 
                ...baseData, 
                docId: nftDoc.id,
                uniqueData,
                ownedData,
            };
            return finalData as NftItem & { uniqueData?: UniqueNft, ownedData?: OwnedNft };
        }

    } catch (error) {
        console.error("Error fetching equipped NFT definition:", error);
    }
    
    return null;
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


const uploadToImgBB = async (base64Image: string): Promise<string | null> => {
    const apiKey = process.env.NEXT_PUBLIC_IMGBB_API_KEY;
    if (!apiKey) {
        console.error("ImgBB API key is not defined.");
        return null;
    }
    
    const cleanBase64 = base64Image.startsWith('data:') ? base64Image.split(',')[1] : base64Image;

    const formData = new FormData();
    formData.append('image', cleanBase64);

    try {
        const response = await fetch(`https://api.imgbb.com/1/upload?key=${apiKey}`, {
            method: 'POST',
            body: formData,
        });
        const result = await response.json();
        if (result.success) {
            return result.data.url;
        } else {
            console.error("ImgBB upload failed:", result.error.message);
            return null;
        }
    } catch (error) {
        console.error("Error uploading to ImgBB:", error);
        return null;
    }
};

const ABOUT_ME_MAX_LENGTH = 50;
const NICKNAME_MAX_LENGTH = 18;

interface EditableProfileData {
    nickname: string;
    aboutMe: string;
    avatarURL: string | null;
    photoURL: string | null;
}

function ProfilePageInternal() {
  const { currentUser, logout, loading: authLoading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const haptic = useHapticFeedback();
  
  const { mutate: globalMutate } = useSWRConfig();
  const mutateCollection = () => globalMutate(['ownedNfts', currentUser?.uid]);

  const [activeSheet, setActiveSheet] = useState<string | null>(null);

  const { profile: stats, isLoading: isDataLoading, mutate: mutateProfile } = useUserProfile(currentUser?.uid);
  
  const { data: equippedNftDef, isLoading: isEquippedNftDefLoading } = useSWR(
    (stats?.premium.equippedNftInstanceId && currentUser?.uid) ? ['equippedNftDef', stats.premium.equippedNftInstanceId, currentUser.uid] : null,
    fetchEquippedNftDefinition
  );
  
  const { data: allAssets, isLoading: areAssetsLoading } = useSWR('allAssets', fetchAllAssets);
  
  const [isSaving, setIsSaving] = useState(false);
  const [editableProfile, setEditableProfile] = useState<EditableProfileData>({ nickname: '', aboutMe: '', avatarURL: null, photoURL: null });
    
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);
  const [topPlayers, setTopPlayers] = useState<Player[]>([]);
  const [leaguePlayers, setLeaguePlayers] = useState<Player[]>([]);
  const [currentPlayerForLeaderboard, setCurrentPlayerForLeaderboard] = useState<Player | null>(null);
  const [isLeaderboardLoading, setIsLeaderboardLoading] = useState(false);

  const [imageToCrop, setImageToCrop] = useState<string | null>(null);
  const [isCropperOpen, setIsCropperOpen] = useState(false);
  const [isUsernameModalOpen, setIsUsernameModalOpen] = useState(false);
  
  const [selectedNftForDialog, setSelectedNftForDialog] = useState<SelectedNft | null>(null);
  const [isNftDetailOpen, setIsNftDetailOpen] = useState(false);

  const isMobile = useIsMobile();
  const [premiumConfig, setPremiumConfig] = useState<{animationUrl: string | null} | null>(null);

  useEffect(() => {
    if (activeSheet) {
      document.body.classList.add('overflow-hidden');
    } else {
      document.body.classList.remove('overflow-hidden');
    }

    return () => {
      document.body.classList.remove('overflow-hidden');
    }
  }, [activeSheet]);

  useEffect(() => {
        const fetchPremiumConfig = async () => {
            const premiumConfigRef = doc(db, 'settings', 'premiumConfig');
            const snap = await getDoc(premiumConfigRef);
            if (snap.exists()) {
                setPremiumConfig(snap.data() as any);
            }
        };
        fetchPremiumConfig();
    }, []);


  useEffect(() => {
    if (stats) {
      setEditableProfile({
        nickname: stats.nickname,
        aboutMe: stats.aboutMe || '',
        avatarURL: stats.avatarURL,
        photoURL: stats.photoURL,
      });
    }
  }, [stats]);


  const handleNicknameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    if (value.length <= NICKNAME_MAX_LENGTH) {
        setEditableProfile(p => ({ ...p, nickname: value }));
    }
  };

  const handleAboutMeChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      let value = e.target.value;
      value = value.replace(/\s{2,}/g, ' '); // Replace multiple spaces with a single one
      value = value.replace(/\n/g, ' '); // Replace newlines with a space
      if (value.length <= ABOUT_ME_MAX_LENGTH) {
          setEditableProfile(p => ({ ...p, aboutMe: value }));
      }
  };

  const handleAvatarFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!event.target.files || event.target.files.length === 0) return;
    const file = event.target.files[0];

    const MAX_SIZE_MB = 5;
    if (file.size > MAX_SIZE_MB * 1024 * 1024) {
        toast({ variant: 'destructive', title: 'Файл слишком большой', description: `Максимальный размер: ${MAX_SIZE_MB}MB.` });
        return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
        toast({ variant: 'destructive', title: 'Неверный тип файла', description: 'Пожалуйста, выберите PNG, JPG или WEBP.' });
        return;
    }
    
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
        setImageToCrop(reader.result as string);
        setIsCropperOpen(true);
    };
    event.target.value = '';
  };
  
  const handleCroppedImage = async (images: { originalBase64: string, croppedBase64: string } | null) => {
      if (!images || !currentUser || !stats) return;
      
      setEditableProfile(prev => ({ ...prev, avatarURL: images.croppedBase64, photoURL: images.originalBase64 }));
      setIsCropperOpen(false);
      setImageToCrop(null);
  };


    const handleSaveChanges = useCallback(async () => {
        if (!currentUser || !stats || !editableProfile.nickname.trim()) {
            toast({ variant: 'destructive', title: 'Ошибка', description: 'Имя не может быть пустым.' });
            return;
        }
        setIsSaving(true);
        try {
            let uploadedAvatarUrl = editableProfile.avatarURL;
            let uploadedPhotoUrl = editableProfile.photoURL;

            if (editableProfile.avatarURL && editableProfile.avatarURL.startsWith('data:image')) {
                const [uploadedOriginal, uploadedAvatar] = await Promise.all([
                    uploadToImgBB(editableProfile.photoURL!),
                    uploadToImgBB(editableProfile.avatarURL)
                ]);

                if (!uploadedOriginal || !uploadedAvatar) {
                    initHapticFeedback().notificationOccurred('warning')
                    throw new Error("Не удалось загрузить аватар.");
                }
                uploadedAvatarUrl = uploadedAvatar;
                uploadedPhotoUrl = uploadedOriginal;
            }

            const userDocRef = doc(db, 'users', currentUser.uid);
            const finalNickname = editableProfile.nickname.trim().replace(/\s{2,}/g, ' ');
            const updatedData = {
                nickname: finalNickname,
                aboutMe: editableProfile.aboutMe.trim(),
                photoURL: uploadedPhotoUrl,
                avatarURL: uploadedAvatarUrl,
            };
            
            await setDoc(userDocRef, updatedData, { merge: true });
            await updateProfile(currentUser, { displayName: finalNickname, photoURL: uploadedPhotoUrl });
            
            mutateProfile({ ...stats, ...updatedData }, false);

            initHapticFeedback().notificationOccurred('success')
            toast({ title: 'Успешно!', description: 'Данные профиля обновлены.' });
            setActiveSheet(null);

        } catch(error) {
            initHapticFeedback().notificationOccurred('error')
            toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось сохранить изменения.' });
        } finally {
            setIsSaving(false);
        }
    }, [currentUser, editableProfile, toast, router, stats, mutateProfile]);

  useEffect(() => {
    if (!authLoading && !currentUser) {
      router.push('/login');
    }
  }, [currentUser, authLoading, router]);
  
  const handleOpenLeaderboard = useCallback(async () => {
    if (!currentUser || !stats) return;
    setIsLeaderboardOpen(true);
    setIsLeaderboardLoading(true);
    setTopPlayers([]);
    setLeaguePlayers([]);

    try {
        const usersRef = collection(db, 'users');

        const qTop = query(usersRef, orderBy('stats.totalScoreCollected', 'desc'), limit(100));
        const topSnapshot = await getDocs(qTop);
        const topPlayersData: Player[] = topSnapshot.docs.map((doc, index) => ({
            rank: index + 1,
            name: doc.data().nickname || `Player ${doc.id.substring(0, 5)}`,
            score: doc.data().stats.totalScoreCollected,
            uid: doc.id,
        }));
        setTopPlayers(topPlayersData);

        const qRank = query(usersRef, where('stats.totalScoreCollected', '>', stats.stats.totalScoreCollected));
        const rankSnapshot = await getDocs(qRank);
        const rank = rankSnapshot.size + 1;
        
        setCurrentPlayerForLeaderboard({
            rank: rank,
            name: stats.nickname,
            score: stats.stats.totalScoreCollected,
            uid: currentUser.uid
        });

        const { currentLeague, nextLeague } = getLeagueInfo(stats.stats.totalScoreCollected);

        let qLeague;
        if (nextLeague) {
            qLeague = query(
                usersRef,
                where('stats.totalScoreCollected', '>=', currentLeague.threshold),
                where('stats.totalScoreCollected', '<', nextLeague.threshold),
                orderBy('stats.totalScoreCollected', 'desc'),
                limit(100)
            );
        } else {
            qLeague = query(
                usersRef,
                where('stats.totalScoreCollected', '>=', currentLeague.threshold),
                orderBy('stats.totalScoreCollected', 'desc'),
                limit(100)
            );
        }
        const leagueSnapshot = await getDocs(qLeague);
        const leaguePlayersData: Player[] = leagueSnapshot.docs.map((doc, index) => ({
            rank: index + 1, 
            name: doc.data().nickname || `Player ${doc.id.substring(0, 5)}`,
            score: doc.data().stats.totalScoreCollected,
            uid: doc.id,
        }));
        setLeaguePlayers(leaguePlayersData);

    } catch (error) {
      console.error("Error fetching leaderboard data:", error);
    } finally {
      setIsLeaderboardLoading(false);
    }
  }, [currentUser, stats]);

  const handleEquipNft = async (nftToEquip: SelectedNft) => {
      if (!currentUser || !stats) return;
      const userDocRef = doc(db, 'users', currentUser.uid);
      const isCurrentlyEquipped = stats.premium.equippedNftInstanceId === nftToEquip.instanceId;
      const isPremium = stats.premium.expiresAt && stats.premium.expiresAt.toDate() > new Date();

      if (!isPremium && !isCurrentlyEquipped) {
          toast({ variant: 'destructive', title: 'Требуется Premium', description: 'Возможность надевать NFT доступна только с Premium-подпиской.' });
          return;
      }

      const newEquippedId = isCurrentlyEquipped ? null : nftToEquip.instanceId;
      try {
          await updateDoc(userDocRef, { 'premium.equippedNftInstanceId': newEquippedId });
          
          mutateProfile({ ...stats, premium: { ...stats.premium, equippedNftInstanceId: newEquippedId } }, false);

          if (selectedNftForDialog?.instanceId === nftToEquip.instanceId) {
              setSelectedNftForDialog(prev => prev ? {...prev, isEquipped: !isCurrentlyEquipped} : null);
          }

      } catch (error) {
          toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось выполнить действие.' });
      }
  };
  
 const handlePinNft = async (nftToPin: SelectedNft) => {
    if (!currentUser || !stats) return;

    const isPinning = !nftToPin.pinned;

    if (isPinning) {
        const ownedNftsColRef = collection(db, 'users', currentUser.uid, 'ownedNfts');
        const q = query(ownedNftsColRef, where("pinned", "==", true));
        const pinnedDocs = await getDocs(q);
        if (pinnedDocs.size >= stats.premium.pinnedNftLimit) {
            toast({ variant: 'destructive', title: 'Достигнут лимит', description: `Вы можете закрепить не более ${stats.premium.pinnedNftLimit} NFT.` });
            return;
        }
    }
    
    try {
        const nftDocRef = doc(db, 'users', currentUser.uid, 'ownedNfts', nftToPin.instanceId);
        
        if (isPinning) {
            await updateDoc(nftDocRef, { pinned: true, pinnedAt: serverTimestamp() });
        } else {
            await updateDoc(nftDocRef, { pinned: false, pinnedAt: deleteField() });
        }

        if (selectedNftForDialog?.instanceId === nftToPin.instanceId) {
            setSelectedNftForDialog(prev => prev ? {...prev, pinned: isPinning} : null);
        }
        
        await mutateCollection();

    } catch (error) {
        console.error("Error pinning NFT:", error);
        toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось закрепить NFT.' });
    }
  };

  const handleOpenCollectionNft = useCallback((nft: SelectedNft) => {
    if (!allAssets) return;
    const { animation, pattern, background } = getAssetsForNft(nft, nft.ownedData, nft.uniqueData);
    setSelectedNftForDialog({ ...nft, source: 'collection', animation, pattern, background });
    setIsNftDetailOpen(true);
  }, [allAssets]);
  
    const getAssetsForNft = useCallback((nftDef?: NftItem, ownedData?: OwnedNft, uniqueData?: UniqueNft) => {
        if (!allAssets) return { animation: undefined, pattern: undefined, background: undefined };
        
        let animId = uniqueData?.animationAssetId || nftDef?.animationAssetId;
        let patternId = uniqueData?.patternAssetId || nftDef?.patternAssetId;
        let backgroundId = uniqueData?.backgroundAssetId || nftDef?.backgroundAssetId;

        return {
            animation: allAssets.animations.find(a => a.id === animId),
            pattern: allAssets.patterns.find(p => p.id === patternId),
            background: allAssets.backgrounds.find(b => b.id === backgroundId),
        };
    }, [allAssets]);


  const handleOpenEquippedNft = () => {
    if (!equippedNftDef || !stats?.premium.equippedNftInstanceId || !allAssets) return;

    const uniqueData = equippedNftDef.uniqueData;
    const ownedData = equippedNftDef.ownedData;

    const { animation, pattern, background } = getAssetsForNft(equippedNftDef, ownedData, uniqueData);

    const dialogData: SelectedNft = {
        ...equippedNftDef,
        instanceId: stats.premium.equippedNftInstanceId,
        isEquipped: true,
        source: 'equipped',
        level: uniqueData?.level ?? ownedData?.level,
        copyNumber: uniqueData?.copyNumber ?? ownedData?.copyNumber,
        pinned: ownedData?.pinned,
        purchasedAt: uniqueData?.purchasedAt ?? ownedData?.purchasedAt,
        animationAssetId: uniqueData?.animationAssetId || equippedNftDef.animationAssetId,
        patternAssetId: uniqueData?.patternAssetId || equippedNftDef.patternAssetId,
        backgroundAssetId: uniqueData?.backgroundAssetId || equippedNftDef.backgroundAssetId,
        animation,
        pattern,
        background,
    };
    setSelectedNftForDialog(dialogData);
    setIsNftDetailOpen(true);
  };


  if (authLoading) {
    return (
      <AppLayout activeItem="/profile">
          <div className="max-w-md mx-auto text-center">
              <div className="flex flex-col items-center text-center">
                  <Skeleton className="w-24 h-24 mb-4 rounded-full" />
                  <Skeleton className="h-10 w-48 mb-2" />
                  <Skeleton className="h-5 w-64" />
              </div>
              <div className="mt-6">
                  <Skeleton className="h-32 w-full rounded-lg" />
              </div>
              <div className="w-full mt-8">
                  <div className="space-y-4">
                      <Skeleton className="h-20 w-full rounded-lg" />
                      <Skeleton className="h-20 w-full rounded-lg" />
                      <Skeleton className="h-20 w-full rounded-lg" />
                  </div>
              </div>
          </div>
      </AppLayout>
    );
  }
  
  if (!currentUser) return null;
  
  const isPremium = !!(stats && stats.premium.expiresAt && stats.premium.expiresAt.toDate() > new Date());

  
  const renderMainMode = () => (
    <div className="w-full animate-in fade-in duration-300">
        
        {stats?.role === 'owner' && (
            <Card className="bg-destructive/20 p-2 mt-6">
                <Button variant="ghost" onClick={() => { haptic.selectionChanged(); router.push('/admin'); }} className="w-full justify-start h-12 text-base text-red-300 hover:text-red-200">
                    <Shield className="w-5 h-5 mr-3"/>
                    <span className="flex-1 font-medium">Админ-панель</span>
                    <ArrowRight className="w-4 h-4"/>
                </Button>
            </Card>
        )}

        <Card className="bg-card/80 p-2 mt-6">
          <div className="space-y-1">
              <Button variant="ghost" onClick={() => { haptic.selectionChanged(); setActiveSheet('collection'); }} className="w-full group justify-start h-12 text-base">
                   <LayoutGrid className="w-5 h-5 mr-3 text-muted-foreground group-hover:text-white"/>
                   <span className="flex-1 font-medium">Коллекция</span>
                   <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:text-white"/>
              </Button>
              <Button variant="ghost" onClick={() => { haptic.selectionChanged(); router.push('/friends'); }} className="w-full group justify-start h-12 text-base">
                   <Users className="w-5 h-5 mr-3 text-muted-foreground group-hover:text-white"/>
                   <span className="flex-1 font-medium">Друзья</span>
                   <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:text-white"/>
              </Button>
              <Button variant="ghost" onClick={() => { haptic.selectionChanged(); setActiveSheet('stats'); }} className="w-full group justify-start h-12 text-base">
                   <BarChartHorizontal className="w-5 h-5 mr-3 text-muted-foreground group-hover:text-white"/>
                   <span className="flex-1 font-medium">Статистика</span>
                   <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:text-white"/>
              </Button>
          </div>
        </Card>
        <Card className="bg-card/80 p-2 mt-4">
            <div className="space-y-1">
                <Button variant="ghost" onClick={() => { haptic.selectionChanged(); setActiveSheet('bots'); }} className="w-full group justify-start h-12 text-base">
                    <Bot className="w-5 h-5 mr-3 text-muted-foreground group-hover:text-white"/>
                    <span className="flex-1 font-medium">Майнеры</span>
                    <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:text-white"/>
                </Button>
                 <Button variant="ghost" onClick={() => { haptic.selectionChanged(); setActiveSheet('premium'); }} className="w-full group justify-start h-12 text-base">
                    <Crown className="w-5 h-5 mr-3 text-muted-foreground group-hover:text-white"/>
                    <span className="flex-1 font-medium">Premium</span>
                    <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:text-white"/>
                </Button>
                 <Button variant="ghost" onClick={() => { haptic.selectionChanged(); setActiveSheet('topup'); }} className="w-full group justify-start h-12 text-base">
                    <Coins className="w-5 h-5 mr-3 text-muted-foreground group-hover:text-white"/>
                    <span className="flex-1 font-medium">Пополнить</span>
                    <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:text-white"/>
                </Button>
            </div>
        </Card>
    </div>
  );

  const renderEditMode = () => (
    <div className="w-full animate-in fade-in duration-300 flex flex-col h-full">
        <div className="p-4 flex items-center justify-between border-b border-border/50">
            <Button variant="ghost" onClick={() => {setActiveSheet(null); initHapticFeedback().impactOccurred('rigid')}}>
                <ArrowLeft className="h-5 w-5" />
                Назад
            </Button>
            <Button variant="ghost" onClick={handleSaveChanges} disabled={isSaving || !editableProfile.nickname.trim()}>
                 {isSaving && <Sparkles className="animate-spin mr-2"/>}
                Готово
            </Button>
        </div>
        <div className="flex-grow overflow-y-auto">
            <div className="relative w-full h-32 flex items-center justify-center bg-muted/30">
                {editableProfile.photoURL && <NextImage src={editableProfile.photoURL} alt="Avatar background" loading='lazy' layout="fill" objectFit="cover" className="opacity-20 blur-md" />}
                <Avatar className="w-28 h-28 shadow-lg ring-4 ring-background z-10">
                  <AvatarImage key={editableProfile.avatarURL} src={editableProfile.avatarURL || `https://api.dicebear.com/8.x/bottts/svg?seed=${currentUser.uid}`} alt="User Avatar" loading='lazy'/>
                  <AvatarFallback><User className="w-12 h-12 text-muted-foreground" /></AvatarFallback>
                </Avatar>
                <Button onClick={() => fileInputRef.current?.click()} variant="secondary" size="icon" className="absolute bottom-4 right-4 z-20 rounded-full" aria-label="Сменить аватар">
                    {isSaving ? <Sparkles className="w-5 h-5 animate-spin" /> : <Camera className="w-5 h-5" />}
                </Button>
            </div>

            <div className="p-4 space-y-6">
                <div className="space-y-1">
                    <Label htmlFor="nicknameEdit" className="block text-left">Имя</Label>
                    <Input id="nicknameEdit" value={editableProfile.nickname} onChange={handleNicknameChange} className="bg-muted/50 text-lg py-6" />
                     <p className="text-xs text-right text-muted-foreground">{editableProfile.nickname.length}/{NICKNAME_MAX_LENGTH}</p>
                </div>
                <div className="space-y-1">
                    <div className="flex justify-between items-center">
                        <Label htmlFor="aboutEdit">О себе</Label>
                        <span className={cn("text-xs font-mono", editableProfile.aboutMe.length > ABOUT_ME_MAX_LENGTH ? "text-destructive" : "text-muted-foreground")}>
                            {editableProfile.aboutMe.length}/{ABOUT_ME_MAX_LENGTH}
                        </span>
                    </div>
                    <Textarea 
                        id="aboutEdit" 
                        placeholder="Расскажите о себе" 
                        value={editableProfile.aboutMe} 
                        onChange={handleAboutMeChange}
                        className="bg-muted/50 text-base resize-none" 
                        rows={2} 
                    />
                </div>
                <button onClick={() => {setIsUsernameModalOpen(true); initHapticFeedback().impactOccurred('rigid')}} className="py-3 flex justify-between items-center border-b border-border/50 w-full text-left">
                    <span className="font-medium">Имя пользователя</span>
                    <div className="flex items-center gap-1">
                        <span className="text-primary">{stats?.username || 'Не задано'}</span>
                        <ArrowRight className="w-4 h-4 text-primary" />
                    </div>
                </button>
            </div>
        </div>
    </div>
  );
  
  return (
    <AppLayout activeItem="/profile">
        <input
            type="file"
            ref={fileInputRef}
            onChange={handleAvatarFileSelect}
            accept="image/png, image/jpeg, image/webp"
            className="hidden"
        />

        {imageToCrop && (
            <AvatarCropperDialog
                isOpen={isCropperOpen}
                onOpenChange={setIsCropperOpen}
                imageSrc={imageToCrop}
                onSave={handleCroppedImage}
            />
        )}
        
        {selectedNftForDialog && stats && (
            <NftDetailDialog
                variant={selectedNftForDialog.source === 'collection' ? 'owned' : 'equipped'}
                isOpen={isNftDetailOpen}
                onOpenChange={setIsNftDetailOpen}
                nft={selectedNftForDialog}
                owner={stats}
                onPin={handlePinNft}
                onEquip={handleEquipNft}
                currentUser={currentUser}
                isMobile={isMobile}
                onBuy={async () => {}}
                isBuying={false}
                mutateProfile={mutateProfile}
                mutateCollection={mutateCollection}
                isPremium={isPremium}
            />
        )}
        
        {currentUser && stats && (
            <UsernameDialog 
                isOpen={isUsernameModalOpen}
                onOpenChange={setIsUsernameModalOpen}
                currentUsername={stats.username || ''}
                userId={currentUser.uid}
                onSave={(newUsername) => {
                    mutateProfile({ ...stats, username: newUsername}, false);
                    setIsUsernameModalOpen(false);
                }}
            />
        )}

        <div className="max-w-md mx-auto text-center w-full">
            {activeSheet === 'edit' ? (
                renderEditMode()
            ) : (
                <>
                    <div className="relative pt-6 pb-4">
                        <div className="absolute top-4 right-0">
                            <Button variant="ghost" onClick={() => { haptic.selectionChanged(); setActiveSheet('edit'); }}>Изменить</Button>
                        </div>
                    </div>

                    <div className="flex flex-col items-center text-center mt-2">
                        <div className="relative">
                            <LightGallery speed={500} plugins={[lgZoom]} elementClassNames="cursor-pointer">
                                <a href={stats?.photoURL || `https://api.dicebear.com/8.x/bottts/svg?seed=${currentUser.uid}`}>
                                    <Avatar className="w-24 h-24 mb-4 shadow-lg ring-2 ring-primary/50">
                                        <AvatarImage loading='lazy' key={stats?.avatarURL} src={stats?.avatarURL || `https://api.dicebear.com/8.x/bottts/svg?seed=${currentUser.uid}`} alt="User Avatar" />
                                        <AvatarFallback><User className="w-12 h-12 text-muted-foreground" /></AvatarFallback>
                                    </Avatar>
                                </a>
                            </LightGallery>
                        </div>
                        <div className="animate-in fade-in duration-300 flex flex-col items-center gap-1">
                           {isDataLoading || !stats ? (
                                <>
                                    <Skeleton className="h-10 w-48 mb-2" />
                                    <Skeleton className="h-5 w-32" />
                                </>
                           ) : (
                                <div className="flex flex-col items-center gap-1">
                                    <h1 className="text-4xl font-bold">
                                       <NicknameDisplay variant="profile" userId={currentUser.uid} />
                                    </h1>
                                    <a href={`https://t.me/${stats.username.replace('@', '')}`} target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:underline">
                                        {stats.username || `@${currentUser.uid.substring(0, 6)}...`}
                                    </a>
                                    {stats.isVerified && (
                                        <p className="text-xs text-muted-foreground max-w-xs mt-1">
                                            <CheckCircle2 className="w-3 h-3 inline-block mr-1 text-primary"/>Этот аккаунт был верифицирован как официальным от представителей UZSCOIN
                                        </p>
                                    )}
                                </div>
                           )}
                        </div>
                    </div>
                    {renderMainMode()}
                </>
            )}
        </div>
      
        <ProfileSheetManager 
            activeSheet={activeSheet} 
            onClose={() => setActiveSheet(null)}
            stats={stats}
            isStatsLoading={isDataLoading}
            onSelectNft={handleOpenCollectionNft}
            onOpenLeaderboard={handleOpenLeaderboard}
        />
      
       {stats && (
          <LeaderboardModal
              isOpen={isLeaderboardOpen}
              onOpenChange={setIsLeaderboardOpen}
              topPlayers={topPlayers}
              leaguePlayers={leaguePlayers}
              currentPlayer={currentPlayerForLeaderboard}
              isLoading={isLeaderboardLoading}
              currentLeagueName={getLeagueInfo(stats?.stats.totalScoreCollected || 0).currentLeague.name}
          />
       )}
    </AppLayout>
  );
}

export default function ProfilePage() {
    return (
        <Suspense fallback={<AppLayout activeItem="/profile"><Skeleton className="h-screen w-full" /></AppLayout>}>
            <ProfilePageInternal />
        </Suspense>
    );
}
