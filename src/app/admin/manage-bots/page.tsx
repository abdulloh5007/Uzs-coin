
'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import { collection, getDocs, doc, setDoc, addDoc, deleteDoc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { useToast } from '@/hooks/use-toast';
import AppLayout from '@/components/AppLayout';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, Bot, Sparkles, UploadCloud, Loader2, Percent, Coins, PlusCircle, Trash2 } from 'lucide-react';
import pako from 'pako';
import Lottie from 'lottie-react';
import { cn } from '@/lib/utils';
import type { BotConfig } from '@/types/bots';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";


const TgsPlayer: React.FC<{ dataUrl: string | null; className?: string }> = ({ dataUrl, className }) => {
    const [animationData, setAnimationData] = useState<object | null>(null);

    useEffect(() => {
        if (dataUrl && (dataUrl.startsWith('data:application/gzip;base64,') || dataUrl.startsWith('data:application/octet-stream;base64,'))) {
            try {
                const base64Data = dataUrl.split(',')[1];
                const compressedData = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
                const decompressedData = pako.inflate(compressedData, { to: 'string' });
                setAnimationData(JSON.parse(decompressedData));
            } catch (error) {
                console.error("Error processing TGS file:", error);
                setAnimationData(null);
            }
        } else {
            setAnimationData(null);
        }
    }, [dataUrl]);

    if (!animationData) {
        return <Bot className="w-8 h-8 text-primary"/>;
    }

    return <div className={cn("w-12 h-12", className)}><Lottie animationData={animationData} loop={true} /></div>
};


const botConfigSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(3, "Название должно быть не менее 3 символов."),
  pricePerDayUzsCoin: z.coerce.number().positive("Цена должна быть положительным числом."),
  productionPerDay: z.coerce.number().positive("Добыча должна быть положительным числом."),
  discountPercent: z.coerce.number().min(0, "Скидка не может быть отрицательной.").max(99, "Скидка не может быть больше 99%."),
  animationUrl: z.string().nullable().optional(),
});

type BotConfigFormValues = z.infer<typeof botConfigSchema>;

const MAX_FILE_SIZE = 2000000; // 2MB

const BotSettingsModal: React.FC<{
    bot: BotConfig | null;
    isOpen: boolean;
    onClose: () => void;
    onSave: (data: BotConfig) => Promise<void>;
}> = ({ bot, isOpen, onClose, onSave }) => {
    const [isDragging, setIsDragging] = useState(false);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const form = useForm<BotConfigFormValues>({
        resolver: zodResolver(botConfigSchema),
        defaultValues: {
            name: '',
            pricePerDayUzsCoin: 0,
            productionPerDay: 0,
            discountPercent: 0,
            animationUrl: null,
        }
    });

    useEffect(() => {
        if (bot) {
            form.reset(bot);
            setPreviewUrl(bot.animationUrl || null);
        } else {
            form.reset({
                name: '', pricePerDayUzsCoin: 0, productionPerDay: 0, discountPercent: 0, animationUrl: null
            });
            setPreviewUrl(null);
        }
    }, [bot, form, isOpen]);

    const handleFileSelect = (file: File | undefined) => {
        if (!file) return;
        if (!file.name.endsWith('.tgs') && file.type !== 'application/gzip' && file.type !== 'application/octet-stream') {
            alert('Разрешены только .tgs файлы.');
            return;
        }
        if (file.size > MAX_FILE_SIZE) {
            alert(`Максимальный размер: ${MAX_FILE_SIZE / 1000000}MB.`);
            return;
        }
        const reader = new FileReader();
        reader.onload = (e) => {
            const result = e.target?.result as string;
            form.setValue('animationUrl', result, { shouldValidate: true });
            setPreviewUrl(result);
        };
        reader.readAsDataURL(file);
    };

    const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault(); e.stopPropagation(); setIsDragging(false);
        if (e.dataTransfer.files?.[0]) handleFileSelect(e.dataTransfer.files[0]);
    };
    
    const onSubmit = async (data: BotConfigFormValues) => {
       await onSave({ ...bot, ...data });
       onClose();
    };

    if (!isOpen) return null;

    return (
        <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-[425px]">
                <DialogHeader>
                    <DialogTitle>{bot ? 'Настроить бота' : 'Добавить нового бота'}</DialogTitle>
                </DialogHeader>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 pt-4">
                        <div
                            onClick={() => fileInputRef.current?.click()}
                             onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(true); }}
                             onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(false); }}
                             onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                             onDrop={handleDrop}
                            className={cn("aspect-square w-full rounded-lg border-2 border-dashed flex items-center justify-center cursor-pointer transition-colors relative bg-muted/20", isDragging ? "border-primary bg-primary/10" : "hover:border-primary/50")}
                        >
                            <input type="file" ref={fileInputRef} className="hidden" accept=".tgs,application/gzip" onChange={(e) => handleFileSelect(e.target.files?.[0])} />
                            {previewUrl ? <TgsPlayer dataUrl={previewUrl} className="p-4 w-1/2 h-1/2" /> : (
                                <div className="text-center text-muted-foreground p-4"><UploadCloud className="mx-auto h-12 w-12" /><p className="mt-2 font-semibold">Перетащите или нажмите для выбора</p></div>
                            )}
                        </div>
                        <FormField control={form.control} name="name" render={({ field }) => (
                            <FormItem><FormLabel>Название</FormLabel><FormControl><Input placeholder="UzsBot" {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>
                        )}/>
                        <FormField control={form.control} name="pricePerDayUzsCoin" render={({ field }) => (
                           <FormItem><FormLabel>Цена за 1 день (UZS-COIN)</FormLabel><FormControl><div className="relative"><Coins className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"/><Input type="number" placeholder="2000" {...field} value={field.value ?? ''} className="pl-8 hide-number-arrows"/></div></FormControl><FormMessage /></FormItem>
                        )}/>
                        <FormField control={form.control} name="productionPerDay" render={({ field }) => (
                           <FormItem><FormLabel>Добыча в день (монеты)</FormLabel><FormControl><div className="relative"><Coins className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"/><Input type="number" placeholder="5000" {...field} value={field.value ?? ''} className="pl-8 hide-number-arrows"/></div></FormControl><FormMessage /></FormItem>
                        )}/>
                        <FormField control={form.control} name="discountPercent" render={({ field }) => (
                           <FormItem><FormLabel>Скидка на 5 дней (%)</FormLabel><FormControl><div className="relative"><Percent className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"/><Input type="number" placeholder="40" {...field} value={field.value ?? ''} className="pl-8 hide-number-arrows"/></div></FormControl><FormMessage /></FormItem>
                        )}/>
                        <DialogFooter>
                            <DialogClose asChild><Button type="button" variant="outline">Отмена</Button></DialogClose>
                            <Button type="submit" disabled={form.formState.isSubmitting}>
                                {form.formState.isSubmitting ? <Loader2 className="animate-spin" /> : 'Сохранить'}
                            </Button>
                        </DialogFooter>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    );
};

const MiningAnimationCard = () => {
    const { toast } = useToast();
    const [animationUrl, setAnimationUrl] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [isDragging, setIsDragging] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const loadAnimation = useCallback(async () => {
        setIsLoading(true);
        try {
            const docRef = doc(db, 'settings', 'miningAnimation');
            const docSnap = await getDoc(docRef);
            if (docSnap.exists()) {
                setAnimationUrl(docSnap.data().url);
            }
        } catch (error) {
            toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось загрузить анимацию.' });
        } finally {
            setIsLoading(false);
        }
    }, [toast]);

    useEffect(() => {
        loadAnimation();
    }, [loadAnimation]);

    const handleFileSelect = (file: File | undefined) => {
        if (!file) return;
        if (!file.name.endsWith('.tgs') && file.type !== 'application/gzip' && file.type !== 'application/octet-stream') {
            alert('Разрешены только .tgs файлы.');
            return;
        }
        if (file.size > MAX_FILE_SIZE) {
            alert(`Максимальный размер: ${MAX_FILE_SIZE / 1000000}MB.`);
            return;
        }
        const reader = new FileReader();
        reader.onload = (e) => {
            const result = e.target?.result as string;
            setAnimationUrl(result);
        };
        reader.readAsDataURL(file);
    };
    
    const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault(); e.stopPropagation(); setIsDragging(false);
        if (e.dataTransfer.files?.[0]) handleFileSelect(e.dataTransfer.files[0]);
    };

    const handleSave = async () => {
        if (!animationUrl) return;
        setIsSaving(true);
        try {
            const docRef = doc(db, 'settings', 'miningAnimation');
            await setDoc(docRef, { url: animationUrl });
            toast({ title: 'Успешно!', description: 'Анимация майнинга сохранена.' });
        } catch (error) {
            toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось сохранить анимацию.' });
        } finally {
            setIsSaving(false);
        }
    };
    
    return (
         <Card className="bg-card/80">
            <CardHeader>
                <CardTitle className="text-xl flex items-center gap-2">
                    <Sparkles className="text-primary"/> Анимация для майнинга
                </CardTitle>
                <CardDescription>Эта анимация будет отображаться на вкладке "Майнинг" в профиле пользователя.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                 {isLoading ? <Skeleton className="aspect-square w-full" /> : (
                     <div
                        onClick={() => fileInputRef.current?.click()}
                        onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(true); }}
                        onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(false); }}
                        onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                        onDrop={handleDrop}
                        className={cn("aspect-square w-full rounded-lg border-2 border-dashed flex items-center justify-center cursor-pointer transition-colors relative bg-muted/20", isDragging ? "border-primary bg-primary/10" : "hover:border-primary/50")}
                    >
                        <input type="file" ref={fileInputRef} className="hidden" accept=".tgs,application/gzip" onChange={(e) => handleFileSelect(e.target.files?.[0])} />
                        {animationUrl ? <TgsPlayer dataUrl={animationUrl} className="p-4 w-1/2 h-1/2" /> : (
                            <div className="text-center text-muted-foreground p-4"><UploadCloud className="mx-auto h-12 w-12" /><p className="mt-2 font-semibold">Перетащите или нажмите для выбора</p></div>
                        )}
                    </div>
                )}
                <Button onClick={handleSave} disabled={isSaving || isLoading || !animationUrl} className="w-full">
                    {isSaving ? <Loader2 className="animate-spin" /> : 'Сохранить анимацию'}
                </Button>
            </CardContent>
        </Card>
    )
}

export default function ManageBotsPage() {
    const { currentUser, loading: authLoading } = useAuth();
    const router = useRouter();
    const { toast } = useToast();
    const [isLoading, setIsLoading] = useState(true);
    const [isAuthorized, setIsAuthorized] = useState(false);
    const [bots, setBots] = useState<BotConfig[]>([]);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [selectedBot, setSelectedBot] = useState<BotConfig | null>(null);

    const loadBotSettings = useCallback(async () => {
        setIsLoading(true);
        try {
            const botsCollectionRef = collection(db, 'bots');
            const querySnapshot = await getDocs(botsCollectionRef);
            const fetchedBots: BotConfig[] = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as BotConfig));
            fetchedBots.sort((a, b) => a.productionPerDay - b.productionPerDay);
            setBots(fetchedBots);
        } catch (error) {
            console.error("Error loading bot settings:", error);
            toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось загрузить настройки ботов.' });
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
                    loadBotSettings();
                } else {
                    router.push('/');
                }
            } catch (error) {
                console.error("Authorization check failed:", error);
                router.push('/');
            }
        };
        checkRoleAndFetch();
    }, [currentUser, authLoading, router, loadBotSettings]);

    const handleOpenModal = (bot: BotConfig | null) => {
        setSelectedBot(bot);
        setIsModalOpen(true);
    };

    const handleSave = async (data: BotConfig) => {
        try {
            const { id, ...botDataToSave } = data;
            if (id) { // Editing existing bot
                const docRef = doc(db, 'bots', id);
                await setDoc(docRef, botDataToSave, { merge: true });
                toast({ title: 'Успешно!', description: `Настройки для "${data.name}" были сохранены.` });
            } else { // Creating new bot
                await addDoc(collection(db, 'bots'), botDataToSave);
                toast({ title: 'Успешно!', description: `Бот "${data.name}" был создан.` });
            }
            loadBotSettings();
        } catch (error) {
            console.error(`Error saving bot settings:`, error);
            toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось сохранить настройки.' });
        }
    };
    
    const handleDelete = async (botId: string) => {
        try {
            await deleteDoc(doc(db, 'bots', botId));
            toast({ title: 'Успешно!', description: `Бот был удален.` });
            loadBotSettings();
        } catch (error) {
            console.error(`Error deleting bot:`, error);
            toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось удалить бота.' });
        }
    };

    const renderBotCard = (bot: BotConfig) => (
        <Card key={bot.id} className="bg-card/80 text-left overflow-hidden flex flex-col">
            <CardHeader>
                <div className="flex items-center gap-3">
                    <div className="p-1 bg-primary/20 rounded-full"><TgsPlayer dataUrl={bot.animationUrl} /></div>
                    <div><CardTitle className="text-xl">{bot.name}</CardTitle></div>
                </div>
            </CardHeader>
            <CardContent className="space-y-4 flex-grow">
                <div className='text-center bg-input/50 p-3 rounded-lg'>
                    <p className='text-sm text-muted-foreground'>Добыча в день (монеты)</p>
                    <p className='text-2xl font-bold text-primary'>{bot.productionPerDay?.toLocaleString()}</p>
                </div>
                <div className="text-center">
                    <p className="text-lg font-semibold flex items-center justify-center gap-1.5">
                        <Coins className="w-5 h-5 text-yellow-400"/>
                        {bot.pricePerDayUzsCoin?.toLocaleString()} UZS-COIN / день
                    </p>
                </div>
            </CardContent>
            <CardDescription className="p-4 pt-0 flex gap-2">
                <Button className="w-full" onClick={() => handleOpenModal(bot)}>Настроить</Button>
                <AlertDialog>
                    <AlertDialogTrigger asChild>
                        <Button variant="destructive" size="icon"><Trash2 className="w-4 h-4" /></Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>Вы уверены?</AlertDialogTitle>
                            <AlertDialogDescription>Это действие удалит бота "{bot.name}" навсегда. Отменить это будет невозможно.</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel>Отмена</AlertDialogCancel>
                            <AlertDialogAction onClick={() => handleDelete(bot.id!)}>Удалить</AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            </CardDescription>
        </Card>
    );

    if (authLoading || isLoading) {
        return (
            <AppLayout><div className="max-w-4xl mx-auto"><Skeleton className="h-9 w-48 mb-4" /><Skeleton className="h-64 w-full" /></div></AppLayout>
        );
    }

    if (!isAuthorized) return null;

    return (
        <AppLayout>
            <div className="max-w-4xl mx-auto">
                <div className="flex justify-between items-center mb-4">
                    <Button variant="ghost" onClick={() => router.push('/admin')}><ArrowLeft className="mr-2 h-4 w-4" />Назад</Button>
                    <Button onClick={() => handleOpenModal(null)}><PlusCircle className="mr-2 h-4 w-4"/>Добавить бота</Button>
                </div>

                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                    <div className="md:col-span-2 lg:col-span-3">
                         <MiningAnimationCard />
                    </div>
                    {bots.length > 0 ? bots.map(renderBotCard) : <p className="text-center text-muted-foreground col-span-full py-8">Боты не найдены. Добавьте нового.</p>}
                </div>
            </div>
            <BotSettingsModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} bot={selectedBot} onSave={handleSave} />
        </AppLayout>
    );
}
