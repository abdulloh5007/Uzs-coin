
'use client';

import React, { Suspense } from 'react';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Sparkles, LayoutGrid, BarChartHorizontal, Bot, Crown, Coins } from 'lucide-react';
import type { ProfileData } from '@/hooks/use-user-profile';
import type { SelectedNft } from '@/types/collections';
import StatsContent from './StatsContent';
import CollectionContent from './CollectionContent'; // Import directly


// Dynamic imports for sheet content
const BotsContent = dynamic(() => import('@/components/profile/BotsContent'), {
  loading: () => <div className="text-center py-10"><Sparkles className="mx-auto h-12 w-12 animate-spin text-primary" /><p className="mt-2 text-muted-foreground">Загрузка...</p></div>,
  ssr: false
});
const PremiumStatusContent = dynamic(() => import('@/components/profile/PremiumStatusContent'), {
  loading: () => <div className="text-center py-10"><Sparkles className="mx-auto h-12 w-12 animate-spin text-primary" /><p className="mt-2 text-muted-foreground">Загрузка...</p></div>,
  ssr: false
});
const TopUpContent = dynamic(() => import('@/components/profile/TopUpContent'), {
  loading: () => <div className="text-center py-10"><Sparkles className="mx-auto h-12 w-12 animate-spin text-primary" /><p className="mt-2 text-muted-foreground">Загрузка...</p></div>,
  ssr: false
});


const ProfileSheet: React.FC<{ children: React.ReactNode, title: string, onBack: () => void }> = ({ children, title, onBack }) => {
    return (
        <motion.div
            key={title}
            className="fixed inset-0 z-40 bg-background flex flex-col"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={{ left: false, right: 0.8 }}
            onDragEnd={(event, info) => {
                if (info.offset.x > 150) {
                    onBack();
                }
            }}
        >
            <div className="flex-shrink-0 p-4 flex items-center border-b border-border/50 max-w-md mx-auto w-full">
                <Button variant="ghost" size="icon" onClick={onBack} className="mr-2">
                    <ArrowLeft className="w-5 h-5" />
                </Button>
                <h2 className="text-xl font-semibold">{title}</h2>
            </div>
            <div className="flex-grow overflow-y-auto p-4 max-w-md mx-auto w-full">
                {children}
            </div>
        </motion.div>
    );
};


interface ProfileSheetManagerProps {
    activeSheet: string | null;
    onClose: () => void;
    stats: ProfileData | null;
    isStatsLoading: boolean;
    onSelectNft: (nft: SelectedNft) => void;
    onOpenLeaderboard: () => void;
}

const ProfileSheetManager: React.FC<ProfileSheetManagerProps> = ({
    activeSheet,
    onClose,
    stats,
    isStatsLoading,
    onSelectNft,
    onOpenLeaderboard,
}) => {

    const renderSheetContent = () => {
        if (!stats) return null;
        switch (activeSheet) {
          case 'collection':
            return <ProfileSheet title="Коллекция" onBack={onClose}>
                        <CollectionContent 
                            onSelectNft={onSelectNft}
                            isCurrentUser={true}
                            pageOwnerId={stats.uid}
                            equippedNftInstanceId={stats.premium.equippedNftInstanceId}
                        />
                    </ProfileSheet>;
          case 'bots':
            return <ProfileSheet title="Майнинг" onBack={onClose}><Suspense fallback={<div>Загрузка...</div>}><BotsContent /></Suspense></ProfileSheet>;
          case 'premium':
            return <ProfileSheet title="Premium" onBack={onClose}><Suspense fallback={<div>Загрузка...</div>}><PremiumStatusContent /></Suspense></ProfileSheet>;
          case 'topup':
            return <ProfileSheet title="Пополнить" onBack={onClose}><Suspense fallback={<div>Загрузка...</div>}><TopUpContent /></Suspense></ProfileSheet>;
           case 'stats':
            return <ProfileSheet title="Статистика" onBack={onClose}><StatsContent stats={stats} isLoading={isStatsLoading} onOpenLeaderboard={onOpenLeaderboard} /></ProfileSheet>;
          default:
            return null;
        }
    };

    return (
        <AnimatePresence>
            {activeSheet && activeSheet !== 'edit' && renderSheetContent()}
        </AnimatePresence>
    );
};

export default ProfileSheetManager;
