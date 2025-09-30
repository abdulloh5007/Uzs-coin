
'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ArrowLeft, Info, Zap, BatteryFull, Palette, Sparkles, Lightbulb } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from '@/lib/utils';
import { initialSkins, defaultSkin } from '@/data/skins';
import SkinCard from '@/components/skins/SkinCard';
import type { UserGameState } from '@/types/game';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/context/AuthContext';


const BOOST_DURATION_MS = 60000;

interface ShopSheetProps {
    isOpen: boolean;
    onClose: () => void;
    gameState: UserGameState;
    updateGameState: (newPartialState: Partial<UserGameState>) => void;
}

const ShopSheet: React.FC<ShopSheetProps> = ({
    isOpen,
    onClose,
    gameState,
    updateGameState
}) => {
    const { currentUser } = useAuth();

    const handleSelectSkin = async (skinId: string) => {
        if (!currentUser) return;
        updateGameState({ selectedSkinId: skinId });
        try {
            const userDocRef = doc(db, 'users', currentUser.uid);
            await setDoc(userDocRef, { selectedSkinId: skinId, lastUpdated: serverTimestamp() }, { merge: true });
        } catch (error) {
            console.error("Error selecting skin:", error);
            // Revert UI on error (or show a toast)
        }
    };

    const handleBuySkin = async (skinId: string, price: number): Promise<boolean> => {
        if (!currentUser || gameState.score < price) return false;
        
        const newState = {
            score: gameState.score - price,
            ownedSkins: [...gameState.ownedSkins, skinId],
            selectedSkinId: skinId,
        };
        updateGameState(newState);

        try {
            const userDocRef = doc(db, 'users', currentUser.uid);
            await setDoc(userDocRef, { ...newState, lastUpdated: serverTimestamp() }, { merge: true });
            return true;
        } catch (error) {
            console.error("Error buying skin:", error);
            // Revert state if save fails
            return false;
        }
    };

    return (
        <AnimatePresence>
            {isOpen && (
                <motion.div
                    key="shop-sheet"
                    initial={{ y: "100%" }}
                    animate={{ y: "0%" }}
                    exit={{ y: "100%" }}
                    transition={{ type: "spring", damping: 30, stiffness: 250 }}
                    className="fixed inset-0 top-[100px] z-30 bg-background flex flex-col container mx-auto max-w-md"
                >
                    <div className="flex-shrink-0 p-4 flex items-center justify-center border-b border-border/50 relative">
                        <Button variant="ghost" size="icon" onClick={onClose} className="absolute left-4">
                            <ArrowLeft className="w-5 h-5" />
                        </Button>
                        <h2 className="text-xl font-semibold">Магазин</h2>
                    </div>
                    <div className="flex-grow overflow-y-auto p-4 space-y-4">
                        <Tabs defaultValue="skins" className="w-full">
                            <TabsList className="grid w-full grid-cols-2 mb-4">
                                <TabsTrigger value="skins">Скины</TabsTrigger>
                                <TabsTrigger value="particles">Частицы</TabsTrigger>
                            </TabsList>
                            <TabsContent value="skins">
                                <div className="grid grid-cols-2 sm:grid-cols-2 gap-4">
                                    {initialSkins.map((skin) => (
                                        <SkinCard
                                            key={skin.id}
                                            skin={{
                                                ...skin,
                                                isOwned: gameState.ownedSkins.includes(skin.id),
                                                isSelected: skin.id === gameState.selectedSkinId,
                                            }}
                                            userBalance={gameState.score}
                                            onSelectSkin={handleSelectSkin}
                                            onBuySkin={handleBuySkin}
                                        />
                                    ))}
                                </div>
                            </TabsContent>
                            <TabsContent value="particles">
                                <div className="flex flex-col items-center justify-center text-center text-muted-foreground h-48">
                                    <Sparkles className="w-10 h-10 mb-4" />
                                    <p className="font-semibold">Магазин частиц в разработке</p>
                                    <p className="text-xs mt-1">Скоро здесь можно будет купить новые эффекты для кликов!</p>
                                </div>
                            </TabsContent>
                        </Tabs>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    );
};

export default ShopSheet;
