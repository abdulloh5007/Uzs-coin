
'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import { doc, getDoc, collection, addDoc, serverTimestamp, getDocs, setDoc, query, orderBy } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, Check, ChevronsUpDown, Loader2 } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import type { AnimatedAsset, Pattern, Background, NftItem } from '@/types/collections';


const createNftSchema = z.object({
    animationAssetId: z.string().min(1, "Нужно выбрать анимацию."),
    patternAssetId: z.string().optional(),
    backgroundAssetId: z.string().optional(),
    price: z.coerce.number().int().positive("Цена должна быть положительной."),
    edition: z.coerce.number().int().positive("Количество должно быть положительным."),
});

type CreateNftFormValues = z.infer<typeof createNftSchema>;


export default function CreateNftPage() {
    const { currentUser, loading: authLoading } = useAuth();
    const router = useRouter();
    const { toast } = useToast();
    const [isAuthorized, setIsAuthorized] = useState(false);
    const [isLoading, setIsLoading] = useState(true);

    // Asset states
    const [animatedAssets, setAnimatedAssets] = useState<AnimatedAsset[]>([]);
    const [patterns, setPatterns] = useState<Pattern[]>([]);
    const [backgrounds, setBackgrounds] = useState<Background[]>([]);

    // Selected assets
    const [selectedAnim, setSelectedAnim] = useState<AnimatedAsset | null>(null);
    const [selectedPattern, setSelectedPattern] = useState<Pattern | null>(null);
    const [selectedBg, setSelectedBg] = useState<Background | null>(null);


    const form = useForm<CreateNftFormValues>({
        resolver: zodResolver(createNftSchema),
        defaultValues: {
            price: undefined,
            edition: undefined,
        },
    });

    useEffect(() => {
        if (authLoading) return;
        if (!currentUser) {
            router.push('/login'); return;
        }
        const checkRole = async () => {
            try {
                const userDocRef = doc(db, 'users', currentUser.uid);
                const docSnap = await getDoc(userDocRef);
                if (docSnap.exists() && docSnap.data().role === 'owner') setIsAuthorized(true);
                else router.push('/');
            } catch (error) { router.push('/'); }
        };
        checkRole();
    }, [currentUser, authLoading, router]);

    const loadAssets = useCallback(async () => {
        setIsLoading(true);
        try {
            const [animSnap, patternSnap, bgSnap] = await Promise.all([
                getDocs(query(collection(db, 'animated_assets'), orderBy('createdAt', 'desc'))),
                getDocs(query(collection(db, 'patterns'), orderBy('createdAt', 'desc'))),
                getDocs(query(collection(db, 'backgrounds'), orderBy('createdAt', 'desc'))),
            ]);
            setAnimatedAssets(animSnap.docs.map(d => ({ id: d.id, ...d.data() } as AnimatedAsset)));
            setPatterns(patternSnap.docs.map(d => ({ id: d.id, ...d.data() } as Pattern)));
            setBackgrounds(bgSnap.docs.map(d => ({ id: d.id, ...d.data() } as Background)));
        } catch (error) {
            toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось загрузить ассеты.' });
        } finally {
            setIsLoading(false);
        }
    }, [toast]);

    useEffect(() => { loadAssets(); }, [loadAssets]);

    const animCollections = useMemo(() => Array.from(new Set(animatedAssets.map(a => a.collectionName))), [animatedAssets]);
    const modelsForSelectedCollection = useMemo(() => {
        const animCollection = form.watch('animationAssetId') ? animatedAssets.find(a => a.id === form.watch('animationAssetId'))?.collectionName : null;
        if (!animCollection) return [];
        return animatedAssets.filter(a => a.collectionName === animCollection);
    }, [animatedAssets, form.watch('animationAssetId')]);


    const handleSelectAnim = (anim: AnimatedAsset) => {
        setSelectedAnim(anim);
        form.setValue('animationAssetId', anim.id, { shouldValidate: true });
    };

    const handleSelectPattern = (pattern: Pattern | null) => {
        setSelectedPattern(pattern);
        form.setValue('patternAssetId', pattern?.id);
    };

    const handleSelectBg = (bg: Background | null) => {
        setSelectedBg(bg);
        form.setValue('backgroundAssetId', bg?.id);
    };
    
    const selectedAnimCollectionName = useMemo(() => {
        if (!selectedAnim) return "Выбрать...";
        return selectedAnim.collectionName;
    }, [selectedAnim]);

    const onSubmit = async (data: CreateNftFormValues) => {
        if (!selectedAnim) {
            toast({ variant: "destructive", title: "Ошибка", description: "Выберите основную анимацию." });
            return;
        }

        const finalNftName = selectedAnim.collectionName;
        const finalNftLowercaseName = selectedAnim.collectionName.toLowerCase().replace(/\s+/g, '_');
        
        try {
            const newNftRef = doc(collection(db, 'nfts'));
            const newNftData: Omit<NftItem, 'docId' | 'viewSettings' | 'cardViewSettings' | 'modalViewSettings'> = {
                id: newNftRef.id,
                name: finalNftName,
                name_lowercase: finalNftLowercaseName,
                type: 'Spectra',
                level: 0,
                price: data.price,
                totalEdition: data.edition,
                edition: data.edition,
                animationAssetId: data.animationAssetId,
                patternAssetId: data.patternAssetId || null,
                backgroundAssetId: data.backgroundAssetId || null,
                createdAt: serverTimestamp(),
            };

            await setDoc(newNftRef, newNftData);

            toast({ title: "NFT создан!", description: `"${finalNftName}" успешно добавлен.` });
            form.reset();
            setSelectedAnim(null);
            setSelectedPattern(null);
            setSelectedBg(null);

        } catch (error) {
            console.error("Error creating NFT:", error);
            toast({ variant: "destructive", title: "Ошибка создания NFT", description: "Произошла ошибка." });
        }
    };
    
    if (isLoading || authLoading) {
        return <AppLayout><Skeleton className="h-screen w-full" /></AppLayout>;
    }

    if (!isAuthorized) return null;
    
    return (
        <AppLayout>
            <div className="max-w-xl mx-auto">
                <Button variant="ghost" onClick={() => router.push('/admin')} className="mb-4"><ArrowLeft className="mr-2 h-4 w-4" />Назад в админ-панель</Button>

                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
                        <Card className="bg-card/80">
                             <CardHeader>
                                <CardTitle className="text-2xl">Создание NFT</CardTitle>
                                <CardDescription>Выберите ассеты, установите цену и количество для нового NFT.</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-6">
                                    <h3 className="text-lg font-semibold">1. Выбор ассетов</h3>
                                    <FormField name="animationAssetId" render={() => (
                                        <div className="grid grid-cols-2 gap-2">
                                            <FormItem>
                                                <FormLabel>Коллекция анимаций</FormLabel>
                                                <Popover><PopoverTrigger asChild>
                                                    <FormControl><Button variant="outline" role="combobox" className="w-full justify-between">{selectedAnimCollectionName}<ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" /></Button></FormControl>
                                                </PopoverTrigger><PopoverContent className="w-[--radix-popover-trigger-width] p-0"><Command><CommandInput placeholder="Поиск..." /><CommandList><CommandEmpty>Не найдено.</CommandEmpty><CommandGroup>
                                                    {animCollections.map(c => <CommandItem key={c} value={c} onSelect={() => { const newAnim = animatedAssets.find(a => a.collectionName === c); if(newAnim) handleSelectAnim(newAnim); }}>{c}</CommandItem>)}
                                                </CommandGroup></CommandList></Command></PopoverContent></Popover>
                                                <FormMessage />
                                            </FormItem>
                                            <FormItem>
                                                <FormLabel>Модель</FormLabel>
                                                <Popover><PopoverTrigger asChild disabled={!selectedAnim}>
                                                    <FormControl><Button variant="outline" role="combobox" className="w-full justify-between">{selectedAnim?.modelName || "Выбрать..."}<ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" /></Button></FormControl>
                                                </PopoverTrigger><PopoverContent className="w-[--radix-popover-trigger-width] p-0"><Command><CommandInput placeholder="Поиск..." /><CommandList><CommandEmpty>Не найдено.</CommandEmpty><CommandGroup>
                                                    {modelsForSelectedCollection.map(a => <CommandItem key={a.id} value={a.modelName} onSelect={() => handleSelectAnim(a)}>{a.modelName}</CommandItem>)}
                                                </CommandGroup></CommandList></Command></PopoverContent></Popover>
                                            </FormItem>
                                        </div>
                                    )} />

                                    <FormField name="patternAssetId" render={() => (<FormItem><FormLabel>Узор</FormLabel>
                                        <Popover><PopoverTrigger asChild><FormControl>
                                            <Button variant="outline" role="combobox" className="w-full justify-between">{selectedPattern?.name || "Выбрать узор (необязательно)"}<ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" /></Button>
                                        </FormControl></PopoverTrigger><PopoverContent className="w-[--radix-popover-trigger-width] p-0"><Command><CommandInput placeholder="Поиск..." /><CommandList><CommandEmpty>Не найдено.</CommandEmpty><CommandGroup>
                                            <CommandItem value="none" onSelect={() => handleSelectPattern(null)}>(Нет)</CommandItem>
                                            {patterns.map(p => <CommandItem key={p.id} value={p.name} onSelect={() => handleSelectPattern(p)}>{p.name}</CommandItem>)}
                                        </CommandGroup></CommandList></Command></PopoverContent></Popover>
                                    </FormItem>)} />

                                    <FormField name="backgroundAssetId" render={() => (<FormItem><FormLabel>Фон</FormLabel>
                                        <Popover><PopoverTrigger asChild><FormControl>
                                            <Button variant="outline" role="combobox" className="w-full justify-between">{selectedBg?.name || "Выбрать фон (необязательно)"}<ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" /></Button>
                                        </FormControl></PopoverTrigger><PopoverContent className="w-[--radix-popover-trigger-width] p-0"><Command><CommandInput placeholder="Поиск..." /><CommandList><CommandEmpty>Не найдено.</CommandEmpty><CommandGroup>
                                            <CommandItem value="none" onSelect={() => handleSelectBg(null)}>(Нет)</CommandItem>
                                            {backgrounds.map(b => <CommandItem key={b.id} value={b.name} onSelect={() => handleSelectBg(b)}>{b.name}</CommandItem>)}
                                        </CommandGroup></CommandList></Command></PopoverContent></Popover>
                                    </FormItem>)} />
                                    
                                <h3 className="text-lg font-semibold pt-4 border-t">2. Настройка цены</h3>
                                <div className="grid grid-cols-2 gap-4">
                                    <FormField control={form.control} name="price" render={({ field }) => (<FormItem><FormLabel>Цена (монеты)</FormLabel><FormControl><Input type="number" placeholder="1500000" {...field} value={field.value ?? ''} className="hide-number-arrows" /></FormControl><FormMessage /></FormItem>)} />
                                    <FormField control={form.control} name="edition" render={({ field }) => (<FormItem><FormLabel>Количество</FormLabel><FormControl><Input type="number" placeholder="5000" {...field} value={field.value ?? ''} className="hide-number-arrows" /></FormControl><FormMessage /></FormItem>)} />
                                </div>
                            </CardContent>
                        </Card>
                        
                        <Button type="submit" disabled={form.formState.isSubmitting} className="w-full !text-base !py-6">
                            {form.formState.isSubmitting && <Loader2 className="animate-spin mr-2" />} Создать NFT
                        </Button>
                    </form>
                </Form>
            </div>
        </AppLayout>
    );
}
