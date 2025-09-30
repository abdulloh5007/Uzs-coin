
'use client';

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Sparkles, Shield, PlusCircle, Wrench, CreditCard, BellRing, Settings, Bot, Crown, ArrowLeft, Palette, MessageSquareWarning } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import AppLayout from '@/components/AppLayout';
import { Button } from '@/components/ui/button';

interface AdminAction {
    path: string;
    icon: React.ElementType;
    label: string;
}

const nftActions: AdminAction[] = [
    { path: '/admin/create-nft', icon: PlusCircle, label: 'Создать NFT' },
    { path: '/admin/manage-nfts', icon: Wrench, label: 'Управление NFT' },
    { path: '/admin/nft-appearance', icon: Settings, label: 'Настройка вида NFT' },
    { path: '/admin/manage-assets', icon: Palette, label: 'Фоны, узоры и анимации' },
];

const settingsActions: AdminAction[] = [
    { path: '/admin/manage-bots', icon: Bot, label: 'Настройка ботов' },
    { path: '/admin/manage-premium', icon: Crown, label: 'Настройка Premium' },
    { path: '/admin/card-details', icon: CreditCard, label: 'Реквизиты' },
];

const userActions: AdminAction[] = [
    { path: '/admin/payment-requests', icon: BellRing, label: 'Запросы на оплату' },
    { path: '/admin/reports', icon: MessageSquareWarning, label: 'Жалобы' },
];

export default function AdminPage() {
    const { currentUser, loading: authLoading } = useAuth();
    const router = useRouter();
    const [isAuthorized, setIsAuthorized] = useState(false);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        if (authLoading) return;
        if (!currentUser) {
            router.push('/login');
            return;
        }

        const checkRole = async () => {
            try {
                const userDocRef = doc(db, 'users', currentUser.uid);
                const docSnap = await getDoc(userDocRef);

                if (docSnap.exists() && docSnap.data().role === 'owner') {
                    setIsAuthorized(true);
                } else {
                    router.push('/');
                }
            } catch (error) {
                console.error("Authorization check failed:", error);
                router.push('/');
            } finally {
                setIsLoading(false);
            }
        };

        checkRole();
    }, [currentUser, authLoading, router]);

    const handleNavigation = (path: string) => {
        router.push(path);
    };

    if (isLoading || authLoading) {
        return <AppLayout children={undefined} />;
    }
    
    if (!isAuthorized) {
        return (
            <div className="flex flex-col min-h-screen items-center justify-center bg-gradient-to-br from-background to-indigo-900/50">
                 <p className="mt-4 text-lg text-foreground">Доступ запрещен.</p>
            </div>
        );
    }

    const renderActionButtons = (actions: AdminAction[]) => (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {actions.map(({ path, icon: Icon, label }) => (
                <Button key={path} variant="outline" className="justify-start h-12 text-base" onClick={() => handleNavigation(path)}>
                    <Icon className="w-5 h-5 mr-3 text-primary"/>
                    <span>{label}</span>
                </Button>
            ))}
        </div>
    );

    return (
        <AppLayout>
            <div className="max-w-4xl mx-auto space-y-8">
                 <Button variant="ghost" onClick={() => router.push('/profile')} className="mb-4 -ml-4">
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Назад в профиль
                </Button>

                <div className="space-y-4">
                    <h2 className="text-xl font-semibold text-foreground">Управление NFT</h2>
                    {renderActionButtons(nftActions)}
                </div>
                
                <div className="space-y-4">
                    <h2 className="text-xl font-semibold text-foreground">Настройки</h2>
                    {renderActionButtons(settingsActions)}
                </div>

                <div className="space-y-4">
                     <h2 className="text-xl font-semibold text-foreground">Пользователи</h2>
                    {renderActionButtons(userActions)}
                </div>
                
            </div>
        </AppLayout>
    );
}
