
'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import { collection, query, where, getDocs, doc, writeBatch, Timestamp, getDoc, increment } from 'firebase/firestore';
import { add, addDays } from 'date-fns';
import { db } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Check, X, Bot, Calendar, User, Image as ImageIcon, List, LayoutGrid, Crown, Coins } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import type { LightGallery as LightGalleryInstance } from 'lightgallery/lightgallery';
import 'lightgallery/css/lightgallery.css';
import 'lightgallery/css/lg-zoom.css';
import lgZoom from 'lightgallery/plugins/zoom';
import type { PaymentRequest } from '@/types/premium';
import type { BotConfig } from '@/types/bots';
import { cn } from '@/lib/utils';
import lightGallery from 'lightgallery';

export default function PaymentRequestsPage() {
    const { currentUser, loading: authLoading } = useAuth();
    const router = useRouter();
    const { toast } = useToast();
    const [isAuthorized, setIsAuthorized] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [requests, setRequests] = useState<PaymentRequest[]>([]);
    const [viewMode, setViewMode] = useState<'list' | 'grid'>('grid');
    const [allBots, setAllBots] = useState<BotConfig[]>([]);

    const lightboxRef = useRef<LightGalleryInstance | null>(null);

    const fetchRequests = useCallback(async () => {
        setIsLoading(true);
        try {
            const reqRef = collection(db, 'payment_requests');
            const q = query(reqRef, where('status', '==', 'pending'));
            
            const botsCollectionRef = collection(db, 'bots');
            
            const [querySnapshot, botsSnap] = await Promise.all([
                getDocs(q),
                getDocs(botsCollectionRef)
            ]);
            
            if (!botsSnap.empty) {
                const fetchedBots = botsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as BotConfig));
                setAllBots(fetchedBots);
            }

            const fetchedRequests: PaymentRequest[] = querySnapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            } as PaymentRequest));
            setRequests(fetchedRequests.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)));
        } catch (error) {
            console.error("Error fetching payment requests:", error);
            toast({ variant: "destructive", title: "Ошибка", description: "Не удалось загрузить запросы." });
        } finally {
            setIsLoading(false);
        }
    }, [toast]);
    
    useEffect(() => {
        if (authLoading) return;
        if (!currentUser) {
            router.push('/login');
            return;
        }

        const checkRoleAndFetch = async () => {
            try {
                const userDocRef = doc(db, 'users', currentUser.uid);
                const docSnap = await getDoc(userDocRef);
                if (docSnap.exists() && docSnap.data().role === 'owner') {
                    setIsAuthorized(true);
                    fetchRequests();
                } else {
                    router.push('/');
                }
            } catch (error) {
                console.error("Authorization check failed:", error);
                router.push('/');
            }
        };

        checkRoleAndFetch();
    }, [currentUser, authLoading, router, fetchRequests]);

    const handleRequest = async (request: PaymentRequest, newStatus: 'approved' | 'rejected') => {
        try {
            const batch = writeBatch(db);
            const requestRef = doc(db, 'payment_requests', request.id);
            const userRef = doc(db, 'users', request.userId);

            if (newStatus === 'approved') {
                const userDoc = await getDoc(userRef);
                const userData = userDoc.data();
                
                // This handler now only processes UZS_COIN top-ups, as bots/premium are bought directly
                if (request.purchaseType === 'uzs_coin' && request.uzsCoinAmount) {
                     batch.update(userRef, {
                        uzs_coin_balance: increment(request.uzsCoinAmount)
                    });
                } else {
                  // This case should ideally not be hit if UI is correct, but as a fallback.
                  console.warn(`Attempted to approve a non-uzs_coin purchase via payment request: ${request.purchaseType}`);
                  toast({ variant: 'destructive', title: 'Неверный тип запроса', description: 'Этот тип покупки должен обрабатываться автоматически.'});
                  return;
                }
            }

            batch.update(requestRef, { status: newStatus });
            await batch.commit();

            toast({ title: "Успешно", description: `Запрос был ${newStatus === 'approved' ? 'одобрен' : 'отклонен'}.` });
            fetchRequests();
        } catch (error) {
            console.error("Error handling request:", error);
            toast({ variant: "destructive", title: "Ошибка", description: "Не удалось обработать запрос." });
        }
    };
    
     const openLightGallery = (imageUrl: string) => {
        if (lightboxRef.current) {
            lightboxRef.current.destroy();
            lightboxRef.current = null;
        }
        
        const instance = lightGallery(document.createElement('div'), {
            dynamic: true,
            dynamicEl: [{ src: imageUrl, thumb: imageUrl }],
            plugins: [lgZoom],
            speed: 500,
            download: false,
        });
        lightboxRef.current = instance;
        
        setTimeout(() => {
            instance.openGallery(0);
        }, 0);
    };

    if (isLoading || authLoading) {
        return (
            <AppLayout>
                <div className="max-w-4xl mx-auto">
                    <Skeleton className="h-9 w-48 mb-4" />
                    <Card className="bg-card/80">
                        <CardHeader>
                            <Skeleton className="h-8 w-64 mb-2" />
                            <Skeleton className="h-4 w-96" />
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <Skeleton className="h-24 w-full" />
                            <Skeleton className="h-24 w-full" />
                            <Skeleton className="h-24 w-full" />
                        </CardContent>
                    </Card>
                </div>
            </AppLayout>
        );
    }
    
    if (!isAuthorized) return null;

    const getRequestDescription = (req: PaymentRequest): { icon: React.ElementType, text: string } => {
        switch (req.purchaseType) {
            case 'uzs_coin':
                return { icon: Coins, text: `${req.uzsCoinAmount?.toLocaleString()} UZS-COIN` };
            default:
                return { icon: User, text: `Неизвестный запрос (${req.purchaseType})` };
        }
    };


    return (
        <AppLayout>
            <div className="max-w-6xl mx-auto">
                <Button variant="ghost" onClick={() => router.push('/admin')} className="mb-4">
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Назад в админ-панель
                </Button>
                <Card className="bg-card/80">
                    <CardHeader>
                        <div className="flex justify-between items-center">
                            <div>
                                <CardTitle>Запросы на пополнение</CardTitle>
                                <CardDescription>Подтвердите или отклоните запросы на пополнение UZS-COIN.</CardDescription>
                            </div>
                            <div className="flex items-center gap-1 p-1 bg-muted rounded-lg">
                                <Button variant={viewMode === 'list' ? 'default' : 'ghost'} size="icon" onClick={() => setViewMode('list')}>
                                    <List className="w-4 h-4" />
                                </Button>
                                <Button variant={viewMode === 'grid' ? 'default' : 'ghost'} size="icon" onClick={() => setViewMode('grid')}>
                                    <LayoutGrid className="w-4 h-4" />
                                </Button>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent>
                         <div
                            className={cn(
                                viewMode === 'grid' 
                                ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" 
                                : "space-y-4"
                            )}
                        >
                            {requests.length > 0 ? (
                                requests.map(req => {
                                    const { icon: PurchaseIcon, text: purchaseText } = getRequestDescription(req);
                                    return (
                                        <div 
                                            key={req.id} 
                                            className={cn(
                                                "bg-input/80 rounded-lg transition-colors hover:bg-input/100",
                                                viewMode === 'list' && "p-4 flex flex-col md:flex-row items-center justify-between gap-4"
                                            )}
                                        >
                                            {viewMode === 'grid' ? (
                                                <div className="flex flex-col h-full">
                                                    <div className="p-4 flex-grow">
                                                        <div className="flex items-center gap-3 mb-4">
                                                            <Avatar className="h-12 w-12 border-2 border-primary/50">
                                                                <AvatarImage src={req.userPhotoUrl || `https://api.dicebear.com/8.x/bottts/svg?seed=${req.userId}`} />
                                                                <AvatarFallback>{req.userNickname.charAt(0)}</AvatarFallback>
                                                            </Avatar>
                                                            <div className="text-sm">
                                                                <p className="font-semibold text-foreground flex items-center gap-1.5"><User className="w-4 h-4" />{req.userNickname}</p>
                                                                <p className="text-muted-foreground flex items-center gap-1.5"><PurchaseIcon className="w-4 h-4" />{purchaseText}</p>
                                                            </div>
                                                        </div>
                                                        <div className="flex items-center justify-center gap-2">
                                                            <Button variant="destructive" size="sm" className="w-full" onClick={() => handleRequest(req, 'rejected')}>
                                                                <X className="mr-2 h-4 w-4" /> Отклонить
                                                            </Button>
                                                            <Button variant="default" size="sm" className="w-full" onClick={() => handleRequest(req, 'approved')}>
                                                                <Check className="mr-2 h-4 w-4" /> Одобрить
                                                            </Button>
                                                        </div>
                                                    </div>
                                                    <CardFooter className="p-4 pt-0 mt-auto">
                                                        <Button variant="outline" size="sm" className="w-full cursor-pointer" onClick={() => openLightGallery(req.receiptImageUrl)}>
                                                            <ImageIcon className="mr-2 h-4 w-4" /> Посмотреть чек
                                                        </Button>
                                                    </CardFooter>
                                                </div>
                                            ) : (
                                                <>
                                                    <div className="flex items-center gap-4 flex-1">
                                                        <Avatar className="h-12 w-12">
                                                            <AvatarImage src={req.userPhotoUrl || `https://api.dicebear.com/8.x/bottts/svg?seed=${req.userId}`} />
                                                            <AvatarFallback>{req.userNickname.charAt(0)}</AvatarFallback>
                                                        </Avatar>
                                                        <div className="text-sm">
                                                            <p className="font-semibold text-foreground flex items-center gap-1.5"><User className="w-4 h-4" />{req.userNickname}</p>
                                                            <p className="text-muted-foreground flex items-center gap-1.5"><PurchaseIcon className="w-4 h-4" />{purchaseText}</p>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => openLightGallery(req.receiptImageUrl)}>
                                                            <ImageIcon className="mr-2 h-4 w-4" /> Чек
                                                        </Button>
                                                        <Button variant="destructive" size="sm" onClick={() => handleRequest(req, 'rejected')}>
                                                            <X className="mr-2 h-4 w-4" /> Отклонить
                                                        </Button>
                                                        <Button variant="default" size="sm" onClick={() => handleRequest(req, 'approved')}>
                                                            <Check className="mr-2 h-4 w-4" /> Одобрить
                                                        </Button>
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    )
                                })
                            ) : (
                                <p className="text-center text-muted-foreground py-8 col-span-full">Новых запросов нет.</p>
                            )}
                        </div>
                    </CardContent>
                </Card>
            </div>
        </AppLayout>
    );
}
