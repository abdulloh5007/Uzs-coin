
'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import { collection, query, orderBy, getDocs, doc, writeBatch, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Check, Shield, User, MessageSquare } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { formatDistanceToNow } from 'date-fns';
import { ru } from 'date-fns/locale';
import type { Report } from '@/types/market';
import Link from 'next/link';

export default function ReportsPage() {
    const { currentUser, loading: authLoading } = useAuth();
    const router = useRouter();
    const { toast } = useToast();
    const [isAuthorized, setIsAuthorized] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [reports, setReports] = useState<Report[]>([]);

    const fetchReports = useCallback(async () => {
        setIsLoading(true);
        try {
            const reportsRef = collection(db, 'reports');
            const q = query(reportsRef, where('status', '==', 'pending'), orderBy('createdAt', 'desc'));
            const querySnapshot = await getDocs(q);
            
            const fetchedReports: Report[] = querySnapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            } as Report));
            setReports(fetchedReports);
        } catch (error) {
            console.error("Error fetching reports:", error);
            toast({ variant: "destructive", title: "Ошибка", description: "Не удалось загрузить жалобы." });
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
            const userDocRef = doc(db, 'users', currentUser.uid);
            const docSnap = await getDoc(userDocRef);
            if (docSnap.exists() && docSnap.data().role === 'owner') {
                setIsAuthorized(true);
                fetchReports();
            } else {
                router.push('/');
            }
        };
        checkRoleAndFetch();
    }, [currentUser, authLoading, router, fetchReports]);

    const handleReportAction = async (reportId: string, newStatus: 'resolved' | 'dismissed') => {
        try {
            const reportRef = doc(db, 'reports', reportId);
            await updateDoc(reportRef, { status: newStatus });
            toast({ title: 'Успешно', description: `Статус жалобы обновлен.` });
            fetchReports();
        } catch (error) {
             toast({ variant: "destructive", title: "Ошибка", description: "Не удалось обновить статус." });
        }
    };
    
    if (isLoading || authLoading) {
        return (
            <AppLayout>
                <div className="max-w-4xl mx-auto">
                    <Skeleton className="h-9 w-48 mb-4" />
                    <Card className="bg-card/80"><CardContent className="p-6"><Skeleton className="h-48 w-full" /></CardContent></Card>
                </div>
            </AppLayout>
        );
    }
    
    if (!isAuthorized) return null;

    return (
        <AppLayout>
            <div className="max-w-4xl mx-auto">
                <Button variant="ghost" onClick={() => router.push('/admin')} className="mb-4">
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Назад в админ-панель
                </Button>
                <Card className="bg-card/80">
                    <CardHeader>
                        <CardTitle>Жалобы от пользователей</CardTitle>
                        <CardDescription>Просмотрите и примите меры по жалобам на лоты.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="space-y-4">
                            {reports.length > 0 ? (
                                reports.map(report => (
                                    <Card key={report.id} className="bg-input/50 p-4">
                                        <div className="flex items-start justify-between">
                                            <div>
                                                 <Link href={`/auction/${report.listingId}`} className="text-primary hover:underline">
                                                    <h4 className="font-semibold text-lg">{report.nftName}</h4>
                                                </Link>
                                                <p className="text-xs text-muted-foreground">
                                                    Жалоба от <span className="font-medium text-foreground">{report.reporterId.substring(0, 8)}...</span> • {formatDistanceToNow(report.createdAt.toDate(), { addSuffix: true, locale: ru })}
                                                </p>
                                            </div>
                                        </div>
                                        <p className="my-3 p-3 bg-background rounded-md text-sm">{report.reportText}</p>
                                        <CardFooter className="p-0 pt-2 flex justify-end gap-2">
                                            <Button size="sm" variant="outline" onClick={() => handleReportAction(report.id, 'dismissed')}>
                                                Отклонить
                                            </Button>
                                             <Button size="sm" variant="destructive" onClick={() => handleReportAction(report.id, 'resolved')}>
                                                Принять меры
                                            </Button>
                                        </CardFooter>
                                    </Card>
                                ))
                            ) : (
                                <p className="text-center text-muted-foreground py-10">Новых жалоб нет.</p>
                            )}
                        </div>
                    </CardContent>
                </Card>
            </div>
        </AppLayout>
    );
}
