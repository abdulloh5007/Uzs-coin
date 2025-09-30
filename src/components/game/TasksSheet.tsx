
'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { ArrowLeft } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import TaskCard from '@/components/tasks/TaskCard';
import { initialMainTasks, initialLeagueTasks } from '@/data/tasks';

interface TasksSheetProps {
    isOpen: boolean;
    onClose: () => void;
}

const TasksSheet: React.FC<TasksSheetProps> = ({ isOpen, onClose }) => {
    const { currentUser } = useAuth();
    const [isLoading, setIsLoading] = useState(true);
    const [userProgress, setUserProgress] = useState<Record<string, number>>({});
    const [completedUnclaimedTaskTierIds, setCompletedUnclaimedTaskTierIds] = useState<string[]>([]);
    const [claimedTaskTierIds, setClaimedTaskTierIds] = useState<string[]>([]);
    
    const loadProgress = useCallback(async (userId: string) => {
        setIsLoading(true);
        try {
            const userDocRef = doc(db, 'users', userId);
            const docSnap = await getDoc(userDocRef);
            if (docSnap.exists()) {
                const data = docSnap.data();
                const newProgress: Record<string, number> = {
                    ownedSkins_length: (data.ownedSkins || []).length,
                    userScore: data.score || 0,
                    totalScoreCollected: data.stats?.totalScoreCollected || data.score || 0,
                };
                setUserProgress(newProgress);
                setCompletedUnclaimedTaskTierIds(data.completedUnclaimedTaskTierIds || []);
                setClaimedTaskTierIds(data.claimedTaskTierIds || []);
            }
        } catch (error) {
            console.error("Error loading task progress:", error);
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        if (currentUser && isOpen) {
          loadProgress(currentUser.uid);
        }
    }, [currentUser, isOpen, loadProgress]);

    const getTierProgress = (progressKey?: string): number => {
        if (!progressKey) return 0;
        return userProgress[progressKey] || 0;
    };
    
    const content = (
        <div className="space-y-6">
            {isLoading ? (
                 <div className="space-y-6">
                    {Array.from({ length: 3 }).map((_, i) => (
                        <Card key={i} className="bg-card/80 border-border/50 shadow-lg w-full">
                            <div className="p-4 space-y-2">
                                <Skeleton className="h-12 w-full" />
                                <Skeleton className="h-12 w-full" />
                            </div>
                        </Card>
                    ))}
                </div>
            ) : (
                <Tabs defaultValue="main" className="w-full">
                    <TabsContent value="main" className="mt-0">
                       <div className="space-y-6">
                        {initialMainTasks.length > 0 ? initialMainTasks.map(task => (
                          <TaskCard key={task.id} task={task} userTierProgressGetter={getTierProgress} completedTierIds={[...completedUnclaimedTaskTierIds, ...claimedTaskTierIds]} />
                        )) : <p className="text-center text-muted-foreground py-8">Основные задания скоро появятся!</p>}
                      </div>
                    </TabsContent>
                    <TabsContent value="league" className="mt-0">
                      <div className="space-y-6">
                          {initialLeagueTasks.length > 0 ? initialLeagueTasks.map(task => (
                              <TaskCard key={task.id} task={task} userTierProgressGetter={getTierProgress} completedTierIds={[...completedUnclaimedTaskTierIds, ...claimedTaskTierIds]}/>
                          )) : <p className="text-center text-muted-foreground py-8">Задания лиг появятся по мере вашего продвижения!</p>}
                      </div>
                    </TabsContent>
                </Tabs>
            )}
        </div>
    );

    return (
        <AnimatePresence>
            {isOpen && (
                <motion.div
                    key="tasks-sheet"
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
                        <h2 className="text-xl font-semibold">Задания</h2>
                    </div>
                    <div className="flex-grow overflow-y-auto p-4 space-y-4">
                        <Tabs defaultValue="main" className="w-full">
                            <TabsList className="grid w-full grid-cols-2 mb-6 bg-card/80">
                                <TabsTrigger value="main" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">Основные</TabsTrigger>
                                <TabsTrigger value="league" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">Лиги</TabsTrigger>
                            </TabsList>
                            <TabsContent value="main" className="mt-0">
                                {isLoading ? (
                                    <div className="space-y-6">
                                        {Array.from({ length: 2 }).map((_, i) => (
                                        <Card key={i} className="bg-card/80 border-border/50 shadow-lg w-full">
                                            <div className="p-4 space-y-2">
                                                <Skeleton className="h-12 w-full" />
                                                <Skeleton className="h-12 w-full" />
                                            </div>
                                        </Card>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="space-y-6">
                                        {initialMainTasks.length > 0 ? initialMainTasks.map(task => (
                                        <TaskCard key={task.id} task={task} userTierProgressGetter={getTierProgress} completedTierIds={[...completedUnclaimedTaskTierIds, ...claimedTaskTierIds]} />
                                        )) : <p className="text-center text-muted-foreground py-8">Основные задания скоро появятся!</p>}
                                    </div>
                                )}
                            </TabsContent>
                             <TabsContent value="league" className="mt-0">
                                {isLoading ? (
                                    <div className="space-y-6">
                                        {Array.from({ length: 4 }).map((_, i) => (
                                        <Card key={i} className="bg-card/80 border-border/50 shadow-lg w-full">
                                            <div className="p-4 space-y-2">
                                                <Skeleton className="h-12 w-full" />
                                            </div>
                                        </Card>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="space-y-6">
                                         {initialLeagueTasks.length > 0 ? initialLeagueTasks.map(task => (
                                            <TaskCard key={task.id} task={task} userTierProgressGetter={getTierProgress} completedTierIds={[...completedUnclaimedTaskTierIds, ...claimedTaskTierIds]}/>
                                        )) : <p className="text-center text-muted-foreground py-8">Задания лиг появятся по мере вашего продвижения!</p>}
                                    </div>
                                )}
                            </TabsContent>
                        </Tabs>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    );
};

export default TasksSheet;
