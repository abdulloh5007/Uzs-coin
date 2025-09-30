
'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import { doc, getDoc, collection, getDocs, updateDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { ArrowLeft, Settings, Scaling, Move, Loader2, Check, ChevronsUpDown, Eye, Film, Sparkles, ImageIcon, LayoutGrid, ShoppingCart, Landmark } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Slider } from '@/components/ui/slider';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import AppLayout from '@/components/AppLayout';
import { useToast } from '@/hooks/use-toast';
import type { NftViewSettings, AnimatedAsset, Background, Pattern, PatternInstance, ViewSettingsCollection } from '@/types/collections';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { cn } from '@/lib/utils';
import Lottie from 'lottie-react';
import pako from 'pako';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipProvider, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { PatternRenderer as GlobalPatternRenderer, TgsPlayer as GlobalTgsPlayer, svgToDataUrl } from '@/components/renderers';


const TgsPlayer: React.FC<{ dataUrl: string, className?: string, style?: React.CSSProperties }> = ({ dataUrl, className, style }) => {
    const [animationData, setAnimationData] = useState<object | null>(null);
    useEffect(() => {
        if (dataUrl && (dataUrl.startsWith('data:application/gzip;base64,') || dataUrl.startsWith('data:application/octet-stream;base64,'))) {
            try {
                const base64Data = dataUrl.split(',')[1];
                const compressedData = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
                const decompressedData = pako.inflate(compressedData, { to: 'string' });
                setAnimationData(JSON.parse(decompressedData));
            } catch (error) {
                setAnimationData(null);
            }
        } else {
            setAnimationData(null);
        }
    }, [dataUrl]);
    if (!animationData) return <div className="p-4 text-center text-muted-foreground">...</div>;
    return (
        <div className={cn("w-full h-full flex items-center justify-center", className)} style={style}>
            <Lottie animationData={animationData} loop={false} autoPlay={true} className="w-full h-full object-contain" />
        </div>
    );
};

const initialViewSubSettings: NftViewSettings = { scale: 100, translateX: 0, translateY: 0, innerShadowBlur: 200, innerShadowOpacity: 0.4 };
const initialViewSettings: ViewSettingsCollection = {
    animation: initialViewSubSettings,
    pattern: initialViewSubSettings,
    background: initialViewSubSettings,
    card: { ...initialViewSubSettings, scale: 100, translateX: 0, translateY: 0 }
};


export default function NftAppearancePage() {
    const { currentUser, loading: authLoading } = useAuth();
    const router = useRouter();
    const { toast } = useToast();
    const [isAuthorized, setIsAuthorized] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);

    const [allAssets, setAllAssets] = useState<{ animations: AnimatedAsset[], patterns: Pattern[], backgrounds: Background[] }>({ animations: [], patterns: [], backgrounds: [] });
    
    const [selectedAnim, setSelectedAnim] = useState<AnimatedAsset | null>(null);
    const [selectedPattern, setSelectedPattern] = useState<Pattern | null>(null);
    const [selectedBg, setSelectedBg] = useState<Background | null>(null);
    
    const [cardViewSettings, setCardViewSettings] = useState<ViewSettingsCollection>(initialViewSettings);
    const [modalViewSettings, setModalViewSettings] = useState<ViewSettingsCollection>(initialViewSettings);
    const [collectionViewSettings, setCollectionViewSettings] = useState<ViewSettingsCollection>(initialViewSettings);
    const [cartViewSettings, setCartViewSettings] = useState<ViewSettingsCollection>(initialViewSettings);
    const [auctionDetailViewSettings, setAuctionDetailViewSettings] = useState<ViewSettingsCollection>(initialViewSettings);
    
    const fetchAllData = useCallback(async () => {
        setIsLoading(true);
        try {
            const [globalSettingsSnap, animSnap, patternSnap, bgSnap] = await Promise.all([
                getDoc(doc(db, 'settings', 'globalNftAppearance')),
                getDocs(collection(db, 'animated_assets')),
                getDocs(collection(db, 'patterns')),
                getDocs(collection(db, 'backgrounds')),
            ]);

            const fetchedAssets = {
                animations: animSnap.docs.map(d => ({ id: d.id, ...d.data() } as AnimatedAsset)),
                patterns: patternSnap.docs.map(d => ({ id: d.id, ...d.data() } as Pattern)),
                backgrounds: bgSnap.docs.map(d => ({ id: d.id, ...d.data() } as Background)),
            };
            setAllAssets(fetchedAssets);

            if (fetchedAssets.animations.length > 0) setSelectedAnim(fetchedAssets.animations[0]);
            if (fetchedAssets.patterns.length > 0) setSelectedPattern(fetchedAssets.patterns[0]);
            if (fetchedAssets.backgrounds.length > 0) setSelectedBg(fetchedAssets.backgrounds[0]);

            if (globalSettingsSnap.exists()) {
                const data = globalSettingsSnap.data();
                setCardViewSettings(data.globalCardView || initialViewSettings);
                setModalViewSettings(data.globalModalView || initialViewSettings);
                setCollectionViewSettings(data.globalCollectionView || initialViewSettings);
                setCartViewSettings(data.globalCartView || initialViewSettings);
                setAuctionDetailViewSettings(data.globalAuctionDetailView || initialViewSettings);
            }

        } catch (error) {
            console.error("Error fetching data:", error);
            toast({ variant: "destructive", title: "Ошибка", description: "Не удалось загрузить данные." });
        } finally {
            setIsLoading(false);
        }
    }, [toast]);

    useEffect(() => {
        if (authLoading) return;
        if (!currentUser) { router.push('/login'); return; }
        const checkRole = async () => {
            try {
                const userDocRef = doc(db, 'users', currentUser.uid);
                const docSnap = await getDoc(userDocRef);
                if (docSnap.exists() && docSnap.data().role === 'owner') {
                    setIsAuthorized(true);
                    await fetchAllData();
                } else {
                    router.push('/');
                }
            } catch (error) {
                router.push('/');
            }
        };
        checkRole();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentUser, authLoading, router]);

    const handleSave = async () => {
        setIsSaving(true);
        try {
            const settingsRef = doc(db, 'settings', 'globalNftAppearance');
            await setDoc(settingsRef, {
                globalCardView: cardViewSettings,
                globalModalView: modalViewSettings,
                globalCollectionView: collectionViewSettings,
                globalCartView: cartViewSettings,
                globalAuctionDetailView: auctionDetailViewSettings,
            }, { merge: true });

            toast({ title: 'Успех!', description: 'Глобальные настройки вида сохранены.' });

        } catch (error) {
            toast({ variant: "destructive", title: "Ошибка", description: "Не удалось сохранить настройки." });
        } finally {
            setIsSaving(false);
        }
    };
    
    if (isLoading || authLoading) {
        return (
            <AppLayout>
                <div className="max-w-6xl mx-auto">
                    <Skeleton className="h-9 w-48 mb-4" />
                    <div className="max-w-xxl grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 mx-auto">
                         <Skeleton className="h-[500px] w-full" />
                         <Skeleton className="h-[500px] w-full" />
                         <Skeleton className="h-[500px] w-full" />
                    </div>
                </div>
            </AppLayout>
        );
    }
    
    if (!isAuthorized) return null;


    const renderPreview = (viewConfig: ViewSettingsCollection, className?: string) => (
        <div className={cn("w-full rounded-lg mb-6 overflow-hidden relative bg-muted/30 flex items-center justify-center", className)}>
             <div className="absolute inset-0 z-20 pointer-events-none" style={{
                 boxShadow: `inset 0px 0px ${viewConfig.card.innerShadowBlur}px rgba(0, 0, 0, ${viewConfig.card.innerShadowOpacity})`
             }}/>
            
            <div className="absolute inset-0 w-full h-full bg-cover bg-center" style={{
                backgroundImage: selectedBg ? `url("${svgToDataUrl(selectedBg.svgCode)}")` : 'none',
                backgroundSize: `${viewConfig.background.scale}%`,
                backgroundPosition: `${viewConfig.background.translateX}% ${viewConfig.background.translateY}%`,
            }}/>

            <div className="absolute w-full h-full">
                {selectedPattern && <GlobalPatternRenderer pattern={selectedPattern} settings={viewConfig.pattern} background={selectedBg}/>}
            </div>

            <div className="absolute w-full h-full flex items-center justify-center">
                 {selectedAnim && <div className="z-30" style={{
                    width: `${viewConfig.animation.scale}%`, height: `${viewConfig.animation.scale}%`,
                    transform: `translateX(${viewConfig.animation.translateX}px) translateY(${viewConfig.animation.translateY}px)`,
                    filter: 'drop-shadow(0 4px 15px hsl(var(--primary) / 0.4))'
                }}>
                    <TgsPlayer dataUrl={selectedAnim.tgsUrl} />
                </div>}
            </div>
        </div>
    );
    
    const renderFullEditor = (viewConfig: ViewSettingsCollection, setViewConfig: React.Dispatch<React.SetStateAction<ViewSettingsCollection>>, previewClassName: string) => (
        <CardContent>
            {renderPreview(viewConfig, previewClassName)}
            <Tabs defaultValue="animation" className="w-full">
                <TabsList className="grid w-full grid-cols-4">
                    <TabsTrigger value="animation"><Film className="w-4 h-4 mr-1" />Анимация</TabsTrigger>
                    <TabsTrigger value="pattern" disabled={!selectedPattern}><Sparkles className="w-4 h-4 mr-1" />Узор</TabsTrigger>
                    <TabsTrigger value="background" disabled={!selectedBg}><ImageIcon className="w-4 h-4 mr-1" />Фон</TabsTrigger>
                    <TabsTrigger value="card"><Eye className="w-4 h-4 mr-1" />Карточка</TabsTrigger>
                </TabsList>
                 <TooltipProvider>
                    <TabsContent value="animation" className="space-y-4 pt-4">
                        <div className="space-y-2"><Label className="flex items-center gap-2 text-xs"><Scaling className="w-4 h-4" />Масштаб (%)</Label><Tooltip><TooltipTrigger asChild><Slider value={[viewConfig.animation.scale]} onValueChange={(v) => setViewConfig(p => ({ ...p, animation: { ...p.animation, scale: v[0] }}))} min={10} max={200} step={1} /></TooltipTrigger><TooltipContent><p>{viewConfig.animation.scale}%</p></TooltipContent></Tooltip></div>
                        <div className="space-y-2"><Label className="flex items-center gap-2 text-xs"><Move className="w-4 h-4" />Смещение X (px)</Label><Tooltip><TooltipTrigger asChild><Slider value={[viewConfig.animation.translateX]} onValueChange={(v) => setViewConfig(p => ({ ...p, animation: { ...p.animation, translateX: v[0] }}))} min={-100} max={100} step={1} /></TooltipTrigger><TooltipContent><p>{viewConfig.animation.translateX}px</p></TooltipContent></Tooltip></div>
                        <div className="space-y-2"><Label className="flex items-center gap-2 text-xs"><Move className="w-4 h-4" />Смещение Y (px)</Label><Tooltip><TooltipTrigger asChild><Slider value={[viewConfig.animation.translateY]} onValueChange={(v) => setViewConfig(p => ({ ...p, animation: { ...p.animation, translateY: v[0] }}))} min={-100} max={100} step={1} /></TooltipTrigger><TooltipContent><p>{viewConfig.animation.translateY}px</p></TooltipContent></Tooltip></div>
                    </TabsContent>
                    <TabsContent value="pattern" className="space-y-4 pt-4">
                        <div className="space-y-2"><Label className="flex items-center gap-2 text-xs"><Scaling className="w-4 h-4" />Масштаб (%)</Label><Tooltip><TooltipTrigger asChild><Slider value={[viewConfig.pattern.scale]} onValueChange={(v) => setViewConfig(p => ({ ...p, pattern: { ...p.pattern, scale: v[0] }}))} min={10} max={300} step={1} /></TooltipTrigger><TooltipContent><p>{viewConfig.pattern.scale}%</p></TooltipContent></Tooltip></div>
                        <div className="space-y-2"><Label className="flex items-center gap-2 text-xs"><Move className="w-4 h-4" />Смещение X (px)</Label><Tooltip><TooltipTrigger asChild><Slider value={[viewConfig.pattern.translateX]} onValueChange={(v) => setViewConfig(p => ({ ...p, pattern: { ...p.pattern, translateX: v[0] }}))} min={-200} max={200} step={1} /></TooltipTrigger><TooltipContent><p>{viewConfig.pattern.translateX}px</p></TooltipContent></Tooltip></div>
                        <div className="space-y-2"><Label className="flex items-center gap-2 text-xs"><Move className="w-4 h-4" />Смещение Y (px)</Label><Tooltip><TooltipTrigger asChild><Slider value={[viewConfig.pattern.translateY]} onValueChange={(v) => setViewConfig(p => ({ ...p, pattern: { ...p.pattern, translateY: v[0] }}))} min={-200} max={200} step={1} /></TooltipTrigger><TooltipContent><p>{viewConfig.pattern.translateY}px</p></TooltipContent></Tooltip></div>
                    </TabsContent>
                    <TabsContent value="background" className="space-y-4 pt-4">
                        <div className="space-y-2"><Label className="flex items-center gap-2 text-xs"><Scaling className="w-4 h-4" />Масштаб (%)</Label><Tooltip><TooltipTrigger asChild><Slider value={[viewConfig.background.scale]} onValueChange={(v) => setViewConfig(p => ({ ...p, background: { ...p.background, scale: v[0] }}))} min={50} max={300} step={1} /></TooltipTrigger><TooltipContent><p>{viewConfig.background.scale}%</p></TooltipContent></Tooltip></div>
                        <div className="space-y-2"><Label className="flex items-center gap-2 text-xs"><Move className="w-4 h-4" />Смещение X (%)</Label><Tooltip><TooltipTrigger asChild><Slider value={[viewConfig.background.translateX]} onValueChange={(v) => setViewConfig(p => ({ ...p, background: { ...p.background, translateX: v[0] }}))} min={0} max={100} step={1} /></TooltipTrigger><TooltipContent><p>{viewConfig.background.translateX}%</p></TooltipContent></Tooltip></div>
                        <div className="space-y-2"><Label className="flex items-center gap-2 text-xs"><Move className="w-4 h-4" />Смещение Y (%)</Label><Tooltip><TooltipTrigger asChild><Slider value={[viewConfig.background.translateY]} onValueChange={(v) => setViewConfig(p => ({ ...p, background: { ...p.background, translateY: v[0] }}))} min={0} max={100} step={1} /></TooltipTrigger><TooltipContent><p>{viewConfig.background.translateY}%</p></TooltipContent></Tooltip></div>
                    </TabsContent>
                    <TabsContent value="card" className="space-y-4 pt-4">
                        <div className="space-y-2"><Label className="flex items-center gap-2 text-xs"><Eye className="w-4 h-4" />Размытие тени (px)</Label><Tooltip><TooltipTrigger asChild><Slider value={[viewConfig.card.innerShadowBlur]} onValueChange={(v) => setViewConfig(p => ({ ...p, card: { ...p.card, innerShadowBlur: v[0] }}))} min={0} max={500} step={5} /></TooltipTrigger><TooltipContent><p>{viewConfig.card.innerShadowBlur}px</p></TooltipContent></Tooltip></div>
                        <div className="space-y-2"><Label className="flex items-center gap-2 text-xs"><Eye className="w-4 h-4" />Непрозрачность тени</Label><Tooltip><TooltipTrigger asChild><Slider value={[viewConfig.card.innerShadowOpacity]} onValueChange={(v) => setViewConfig(p => ({ ...p, card: { ...p.card, innerShadowOpacity: v[0] }}))} min={0} max={1} step={0.05} /></TooltipTrigger><TooltipContent><p>{viewConfig.card.innerShadowOpacity}</p></TooltipContent></Tooltip></div>
                    </TabsContent>
                </TooltipProvider>
            </Tabs>
        </CardContent>
    );

    return (
        <AppLayout>
            <div className="max-w-7xl mx-auto">
                <Button variant="ghost" onClick={() => router.push('/admin')} className="mb-4">
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Назад в админ-панель
                </Button>
                
                <div className="text-center mb-4">
                    <h1 className="text-3xl font-bold flex items-center justify-center gap-2">
                        <Settings className="w-8 h-8 text-primary"/>
                        Глобальная настройка вида NFT
                    </h1>
                    <p className="text-muted-foreground">Настройте отображение для всех NFT в приложении.</p>
                </div>

                <Card className="max-w-sm mx-auto mb-8 bg-card/80">
                    <CardHeader><CardTitle className="text-lg">Тестовые ассеты</CardTitle></CardHeader>
                    <CardContent className="space-y-4">
                        <Popover><PopoverTrigger asChild>
                            <Button variant="outline" role="combobox" className="w-full justify-between">{selectedAnim?.modelName || "Выбрать анимацию..."}<ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" /></Button>
                        </PopoverTrigger><PopoverContent className="w-[--radix-popover-trigger-width] p-0"><Command><CommandList><CommandGroup>
                            {allAssets.animations.map(a => <CommandItem key={a.id} onSelect={() => setSelectedAnim(a)}>{a.collectionName} - {a.modelName}</CommandItem>)}
                        </CommandGroup></CommandList></Command></PopoverContent></Popover>

                        <Popover><PopoverTrigger asChild>
                            <Button variant="outline" role="combobox" className="w-full justify-between">{selectedPattern?.name || "Выбрать узор..."}<ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" /></Button>
                        </PopoverTrigger><PopoverContent className="w-[--radix-popover-trigger-width] p-0"><Command><CommandList><CommandGroup>
                           <CommandItem onSelect={() => setSelectedPattern(null)}>(Нет)</CommandItem>
                           {allAssets.patterns.map(p => <CommandItem key={p.id} onSelect={() => setSelectedPattern(p)}>{p.name}</CommandItem>)}
                        </CommandGroup></CommandList></Command></PopoverContent></Popover>

                        <Popover><PopoverTrigger asChild>
                            <Button variant="outline" role="combobox" className="w-full justify-between">{selectedBg?.name || "Выбрать фон..."}<ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" /></Button>
                        </PopoverTrigger><PopoverContent className="w-[--radix-popover-trigger-width] p-0"><Command><CommandList><CommandGroup>
                            <CommandItem onSelect={() => setSelectedBg(null)}>(Нет)</CommandItem>
                            {allAssets.backgrounds.map(b => <CommandItem key={b.id} onSelect={() => setSelectedBg(b)}>{b.name}</CommandItem>)}
                        </CommandGroup></CommandList></Command></PopoverContent></Popover>
                    </CardContent>
                </Card>


                <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-5 gap-8 items-start">
                     <Card className="bg-card/80">
                        <CardHeader><CardTitle>Вид карточки</CardTitle></CardHeader>
                        {renderFullEditor(cardViewSettings, setCardViewSettings, "aspect-square max-w-sm mx-auto")}
                    </Card>
                     <Card className="bg-card/80">
                        <CardHeader><CardTitle>Модальный вид</CardTitle></CardHeader>
                         {renderFullEditor(modalViewSettings, setModalViewSettings, "aspect-video max-w-md mx-auto")}
                    </Card>
                    <Card className="bg-card/80">
                        <CardHeader><CardTitle className="flex items-center gap-2"><LayoutGrid className="w-5 h-5"/>Вид в коллекции</CardTitle></CardHeader>
                        {renderFullEditor(collectionViewSettings, setCollectionViewSettings, "aspect-[9/10] max-w-xs mx-auto")}
                    </Card>
                    <Card className="bg-card/80">
                        <CardHeader><CardTitle className="flex items-center gap-2"><ShoppingCart className="w-5 h-5"/>Вид в корзине</CardTitle></CardHeader>
                        {renderFullEditor(cartViewSettings, setCartViewSettings, "aspect-square w-32 h-32 mx-auto")}
                    </Card>
                     <Card className="bg-card/80">
                        <CardHeader><CardTitle className="flex items-center gap-2"><Landmark className="w-5 h-5"/>Вид на аукционе</CardTitle></CardHeader>
                        {renderFullEditor(auctionDetailViewSettings, setAuctionDetailViewSettings, "aspect-square max-w-sm mx-auto")}
                    </Card>
                </div>

                 <div className="mt-8 flex justify-end items-center gap-4 max-w-7xl mx-auto">
                    <Button onClick={handleSave} disabled={isSaving}>
                        {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}
                        Сохранить глобальные настройки
                    </Button>
                </div>
            </div>
        </AppLayout>
    );
}
