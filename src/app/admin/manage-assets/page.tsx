
'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useForm, Controller, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import { doc, getDoc, collection, getDocs, setDoc, addDoc, deleteDoc, serverTimestamp, query, orderBy } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from '@/hooks/use-toast';
import AppLayout from '@/components/AppLayout';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, PlusCircle, Image as ImageIcon, Sparkles, Trash2, Upload, Loader2, Wand2, Film, ChevronsUpDown, Check, Search, X, Package } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Slider } from '@/components/ui/slider';
import { Label } from '@/components/ui/label';
import NextImage from 'next/image';
import { cn } from '@/lib/utils';
import type { Background, Pattern, PatternInstance, AnimatedAsset } from '@/types/collections';
import pako from 'pako';
import Lottie from 'lottie-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';


const TgsPlayer: React.FC<{ dataUrl: string | null; className?: string }> = ({ dataUrl, className }) => {
    const [animationData, setAnimationData] = useState<object | null>(null);

    useEffect(() => {
        if (dataUrl && (dataUrl.startsWith('data:application/gzip;base64,') || dataUrl.startsWith('data:application/octet-stream;base64,'))) {
            try {
                const base64Data = dataUrl.split(',')[1];
                const compressedData = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
                const decompressedData = pako.inflate(compressedData, { to: 'string' });
                setAnimationData(JSON.parse(decompressedData));
            } catch (error) { setAnimationData(null); }
        } else { setAnimationData(null); }
    }, [dataUrl]);

    if (!animationData) return <Film className="w-10 h-10 text-muted-foreground"/>;
    return <div className={cn("w-full h-full", className)}><Lottie animationData={animationData} loop={false} autoplay={false} /></div>
};


const vortexTemplate: Omit<PatternInstance, 'id'>[] = [
    { scale: 100, positionX: 383, positionY: 383, opacity: 1, rotation: 0 }
];


const svgToDataUrl = (svg: string): string => {
    if (!svg || !svg.trim().startsWith('<svg')) return "";
    try {
        return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
    } catch (e) {
        return "";
    }
};

const MAX_FILE_SIZE = 2000000;

// --- Schemas ---
const hexColorValidation = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Неверный HEX-формат (напр. #RRGGBB)").optional().or(z.literal(''));

const backgroundSchema = z.object({
    name: z.string().min(2, "Название должно быть не менее 2 символов."),
    rarityPercent: z.coerce.number().int().min(0).max(100).optional(),
    svgCode: z.string().min(1, "Требуется SVG код."),
    patternColor: hexColorValidation,
    textColor: hexColorValidation,
});

const patternInstanceSchema = z.object({
    id: z.number(),
    scale: z.number().min(1).max(200),
    positionX: z.number().min(0).max(768),
    positionY: z.number().min(0).max(768),
    opacity: z.number().min(0).max(1),
    rotation: z.number().min(-360).max(360),
});

const patternSchema = z.object({
    name: z.string().min(2, "Название должно быть не менее 2 символов."),
    rarityPercent: z.coerce.number().int().min(0).max(100).optional(),
    svgCode: z.string().min(1, "Требуется SVG код."),
    iconSvgCode: z.string().optional(),
    instances: z.array(patternInstanceSchema).min(1, "Требуется хотя бы один экземпляр узора.").max(30, "Максимум 30 экземпляров."),
});

const animationSchema = z.object({
    collectionName: z.string().min(2, "Требуется название коллекции."),
    modelName: z.string().min(2, "Требуется название модели."),
    rarityPercent: z.coerce.number().int().min(0).max(100).optional(),
    tgsUrl: z.string().min(1, "Требуется TGS файл."),
});

// --- Asset Modals ---
const AnimationModal: React.FC<{
    isOpen: boolean; onOpenChange: (open: boolean) => void;
    onSave: (data: any) => Promise<void>; asset?: AnimatedAsset | null;
    existingCollections: string[];
}> = ({ isOpen, onOpenChange, onSave, asset, existingCollections }) => {
    const form = useForm({
        resolver: zodResolver(animationSchema),
        defaultValues: { collectionName: '', modelName: '', rarityPercent: undefined, tgsUrl: '' }
    });
    const fileInputRef = useRef<HTMLInputElement>(null);
    const watchedTgsUrl = form.watch('tgsUrl');
    const [isDragging, setIsDragging] = useState(false);
    const [isComboboxOpen, setIsComboboxOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    
    useEffect(() => { 
        form.reset(asset || { collectionName: '', modelName: '', rarityPercent: undefined, tgsUrl: '' }); 
        setSearchQuery(asset?.collectionName || "");
    }, [asset, isOpen, form]);

    const handleFileSelect = (file: File | undefined) => {
        if (!file) return;
        if (!file.name.endsWith('.tgs') && file.type !== 'application/gzip' && file.type !== 'application/octet-stream') {
            alert('Разрешены только .tgs файлы.'); return;
        }
        if (file.size > MAX_FILE_SIZE) {
            alert(`Максимальный размер: ${MAX_FILE_SIZE / 1000000}MB.`); return;
        }
        const reader = new FileReader();
        reader.onload = (e) => form.setValue('tgsUrl', e.target?.result as string, { shouldValidate: true });
        reader.readAsDataURL(file);
    };
    
    const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
        if (e.dataTransfer.files?.[0]) {
            handleFileSelect(e.dataTransfer.files[0]);
        }
    };

    const onSubmit = async (data: any) => { await onSave(data); onOpenChange(false); };

    const filteredCollections = existingCollections.filter(c => c.toLowerCase().includes(searchQuery.toLowerCase()));
    const showCreateOption = searchQuery && !existingCollections.some(c => c.toLowerCase() === searchQuery.toLowerCase());

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader><DialogTitle>{asset ? 'Редактировать' : 'Добавить'} анимацию</DialogTitle></DialogHeader>
                <Form {...form}><form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 pt-4">
                    <div
                        onClick={() => fileInputRef.current?.click()}
                        onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(true); }}
                        onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(false); }}
                        onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                        onDrop={handleDrop}
                        className={cn(
                            "aspect-square w-full bg-muted/30 overflow-hidden cursor-pointer flex items-center justify-center rounded-lg border-2 border-dashed",
                            "transition-colors",
                            isDragging ? "border-primary bg-primary/10" : "border-border hover:border-primary/50"
                        )}
                    >
                        <input type="file" ref={fileInputRef} className="hidden" accept=".tgs,application/gzip,application/octet-stream" onChange={(e) => handleFileSelect(e.target.files?.[0])} />
                        {watchedTgsUrl ? <TgsPlayer dataUrl={watchedTgsUrl} className="w-1/2 h-1/2"/> : <div className="text-center text-muted-foreground"><Upload className="w-16 h-16 mx-auto" /><p>Нажмите или перетащите для выбора .tgs</p></div>}
                    </div>
                    
                    <FormField
                        control={form.control}
                        name="collectionName"
                        render={({ field }) => (
                            <FormItem>
                                <FormLabel>Название коллекции</FormLabel>
                                <Popover open={isComboboxOpen} onOpenChange={setIsComboboxOpen}>
                                    <PopoverTrigger asChild>
                                        <FormControl>
                                            <Button variant="outline" role="combobox" className="w-full justify-between">{field.value || "Выбрать коллекцию..."}<ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" /></Button>
                                        </FormControl>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
                                        <Command>
                                            <CommandInput placeholder="Поиск или создание..." value={searchQuery} onValueChange={setSearchQuery} />
                                            <CommandList>
                                                <CommandEmpty>Ничего не найдено.</CommandEmpty>
                                                <CommandGroup>
                                                    {filteredCollections.map((collection) => (
                                                        <CommandItem
                                                            value={collection}
                                                            key={collection}
                                                            onSelect={() => {
                                                                form.setValue("collectionName", collection, { shouldValidate: true });
                                                                setSearchQuery(collection);
                                                                setIsComboboxOpen(false);
                                                            }}
                                                        >
                                                          <Check className={cn("mr-2 h-4 w-4", collection === field.value ? "opacity-100" : "opacity-0")} />
                                                          {collection}
                                                        </CommandItem>
                                                    ))}
                                                     {showCreateOption && (
                                                        <CommandItem
                                                            onSelect={() => {
                                                                form.setValue("collectionName", searchQuery, { shouldValidate: true });
                                                                setIsComboboxOpen(false);
                                                            }}
                                                        >
                                                            <PlusCircle className="mr-2 h-4 w-4" />
                                                            Создать коллекцию "{searchQuery}"
                                                        </CommandItem>
                                                    )}
                                                </CommandGroup>
                                            </CommandList>
                                        </Command>
                                    </PopoverContent>
                                </Popover>
                                <FormMessage />
                            </FormItem>
                        )}
                    />
                    <FormField control={form.control} name="modelName" render={({ field }) => (<FormItem><FormLabel>Название модели</FormLabel><FormControl><Input placeholder="White Pepe" {...field} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="rarityPercent" render={({ field }) => (<FormItem><FormLabel>Редкость (%)</FormLabel><FormControl><Input type="number" placeholder="5" {...field} value={field.value ?? ''} className="w-24 hide-number-arrows" /></FormControl><FormMessage /></FormItem>)} />
                    <DialogFooter className="pt-4"><DialogClose asChild><Button type="button" variant="outline">Отмена</Button></DialogClose><Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting && <Loader2 className="animate-spin mr-2" />}Сохранить</Button></DialogFooter>
                </form></Form>
            </DialogContent>
        </Dialog>
    );
};

const BackgroundModal: React.FC<{ isOpen: boolean; onOpenChange: (open: boolean) => void; onSave: (data: any) => Promise<void>; asset?: Background | null; }> = ({ isOpen, onOpenChange, onSave, asset }) => {
    const form = useForm({
        resolver: zodResolver(backgroundSchema),
        defaultValues: { name: '', svgCode: '', rarityPercent: undefined, patternColor: '', textColor: '' }
    });
    const watchedSvgCode = form.watch('svgCode');
    const svgDataUrl = useMemo(() => watchedSvgCode ? svgToDataUrl(watchedSvgCode) : null, [watchedSvgCode]);
    const [isDragging, setIsDragging] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const defaultValues = {
            name: '',
            svgCode: '',
            rarityPercent: undefined,
            patternColor: '',
            textColor: '',
        };
        form.reset(asset ? { ...defaultValues, ...asset } : defaultValues);
    }, [asset, isOpen, form]);

    const handleFileSelect = (file: File | undefined) => {
        if (!file) return;
        if (!file.name.endsWith('.svg') && file.type !== 'image/svg+xml') {
            alert('Разрешены только .svg файлы.'); return;
        }
        const reader = new FileReader();
        reader.onload = (e) => form.setValue('svgCode', e.target?.result as string, { shouldValidate: true });
        reader.readAsText(file);
    };
    
    const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault(); e.stopPropagation(); setIsDragging(false);
        if (e.dataTransfer.files?.[0]) handleFileSelect(e.dataTransfer.files[0]);
    };

    const onSubmit = async (data: any) => { await onSave(data); onOpenChange(false); };

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader><DialogTitle>{asset ? 'Редактировать' : 'Добавить'} фон</DialogTitle></DialogHeader>
                <Form {...form}><form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 pt-4">
                    <Card 
                        className="aspect-square w-full bg-muted/30 overflow-hidden"
                    >
                         <CardContent className={cn("p-0 h-full w-full relative bg-cover bg-center transition-colors", isDragging ? "border-2 border-dashed border-primary bg-primary/10" : "border-2 border-dashed border-transparent")} style={{ backgroundImage: svgDataUrl ? `url("${svgDataUrl}")` : 'none' }}>
                            {!svgDataUrl && <div className="flex items-center justify-center h-full text-muted-foreground"><ImageIcon className="w-16 h-16" /></div>}
                        </CardContent>
                    </Card>
                    <div className="grid grid-cols-[1fr_auto] gap-2">
                        <FormField control={form.control} name="name" render={({ field }) => (<FormItem><FormLabel>Название</FormLabel><FormControl><Input placeholder="Звездная ночь" {...field} /></FormControl><FormMessage /></FormItem>)} />
                        <FormField control={form.control} name="rarityPercent" render={({ field }) => (<FormItem><FormLabel>Редкость (%)</FormLabel><FormControl><Input type="number" placeholder="5" {...field} value={field.value ?? ''} className="w-24 hide-number-arrows" /></FormControl><FormMessage /></FormItem>)} />
                    </div>
                    <FormField control={form.control} name="svgCode" render={({ field }) => (<FormItem><FormLabel>SVG код фона</FormLabel><FormControl>
                         <Textarea 
                            placeholder="<svg>...</svg> или перетащите файл" 
                            {...field} 
                            className="font-mono text-xs" 
                            rows={6} 
                            onDrop={(e) => handleDrop(e as any)}
                         />
                    </FormControl><FormMessage /></FormItem>)} />

                    <div className="grid grid-cols-2 gap-4">
                        <FormField
                            control={form.control} name="patternColor"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Цвет узора (HEX)</FormLabel>
                                    <FormControl>
                                        <div className="relative">
                                            <Input placeholder="#FFFFFF" {...field} className="pl-10" />
                                            <div className="absolute left-2 top-1/2 h-6 w-6 rounded-full border -translate-y-1/2" style={{ backgroundColor: field.value || 'transparent' }} />
                                        </div>
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )} />
                        <FormField
                            control={form.control} name="textColor"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Цвет текста (HEX)</FormLabel>
                                    <FormControl>
                                         <div className="relative">
                                            <Input placeholder="#000000" {...field} className="pl-10" />
                                            <div className="absolute left-2 top-1/2 h-6 w-6 rounded-full border -translate-y-1/2" style={{ backgroundColor: field.value || 'transparent' }} />
                                        </div>
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )} />
                    </div>

                    <DialogFooter className="pt-4"><DialogClose asChild><Button type="button" variant="outline">Отмена</Button></DialogClose><Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting && <Loader2 className="animate-spin mr-2" />}Сохранить</Button></DialogFooter>
                </form></Form>
            </DialogContent>
        </Dialog>
    );
};

const PatternModal: React.FC<{ isOpen: boolean; onOpenChange: (open: boolean) => void; onSave: (data: any) => Promise<void>; asset?: Pattern | null; }> = ({ isOpen, onOpenChange, onSave, asset }) => {
    const form = useForm({ resolver: zodResolver(patternSchema), defaultValues: { name: '', svgCode: '', iconSvgCode: '', rarityPercent: undefined, instances: [] } });
    const { fields, append, remove, replace } = useFieldArray({ control: form.control, name: 'instances' });
    const [selectedInstanceId, setSelectedInstanceId] = useState<number | null>(null);
    const watchedInstances = form.watch('instances');
    const watchedSvgCode = form.watch('svgCode');
    const svgDataUrl = useMemo(() => watchedSvgCode ? svgToDataUrl(watchedSvgCode) : null, [watchedSvgCode]);
    const selectedInstanceIndex = useMemo(() => fields.findIndex(field => field.id === selectedInstanceId), [fields, selectedInstanceId]);

    const [isDragging, setIsDragging] = useState(false);

    useEffect(() => { form.reset(asset || { name: '', svgCode: '', iconSvgCode: '', rarityPercent: undefined, instances: [] }); setSelectedInstanceId(null); }, [asset, isOpen, form]);
    
    const handleFileSelect = (file: File | undefined, fieldName: 'svgCode' | 'iconSvgCode') => {
        if (!file) return;
        if (!file.name.endsWith('.svg') && file.type !== 'image/svg+xml') {
            alert('Разрешены только .svg файлы.'); return;
        }
        const reader = new FileReader();
        reader.onload = (e) => form.setValue(fieldName, e.target?.result as string, { shouldValidate: true });
        reader.readAsText(file);
    };

    const handleDrop = (e: React.DragEvent<HTMLTextAreaElement>, fieldName: 'svgCode' | 'iconSvgCode') => {
        e.preventDefault(); e.stopPropagation();
        if (e.dataTransfer.files?.[0]) handleFileSelect(e.dataTransfer.files[0], fieldName);
    };

    const applyVortexTemplate = () => { const templatedInstances = vortexTemplate.map((item, index) => ({ ...item, id: Date.now() + index })); replace(templatedInstances); };
    
    const addInstance = () => { const newId = Date.now(); append({ id: newId, scale: 10, positionX: 384, positionY: 384, opacity: 1, rotation: 0 }); setSelectedInstanceId(newId); };
    const onSubmit = async (data: any) => { await onSave(data); onOpenChange(false); };

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}><DialogContent className="max-w-7xl h-[90vh] flex flex-col">
            <DialogHeader><DialogTitle>{asset ? 'Редактировать' : 'Добавить'} узор</DialogTitle></DialogHeader>
            <Form {...form}><form onSubmit={form.handleSubmit(onSubmit)} className="grid grid-cols-1 lg:grid-cols-[1fr_400px] gap-6 flex-1 overflow-hidden">
                <div className="flex flex-col items-center justify-center gap-4 overflow-hidden">
                    <Card className="w-[768px] h-[768px] flex-shrink-0 bg-muted/30 overflow-hidden relative"><CardContent className="p-0 h-full w-full relative">
                        {svgDataUrl && watchedInstances.map((instance, index) => (
                            <div key={instance.id} className="absolute" style={{ left: `${instance.positionX}px`, top: `${instance.positionY}px`, width: `${instance.scale * 7.68}px`, height: `${instance.scale * 7.68}px`, opacity: instance.opacity, transform: `translate(-50%, -50%) rotate(${instance.rotation}deg)`, zIndex: selectedInstanceIndex === index ? 10 : 1, transition: 'outline 0.2s ease', outline: selectedInstanceIndex === index ? '2px solid hsl(var(--primary))' : 'none' }}>
                                <div className="w-full h-full" style={{ backgroundImage: `url(${svgDataUrl})`, backgroundSize: 'contain', backgroundRepeat: 'no-repeat', backgroundPosition: 'center' }} />
                            </div>
                        ))}
                    </CardContent></Card>
                </div>
                <div className="flex flex-col gap-4 overflow-y-auto pr-2">
                    <div className="grid grid-cols-[1fr_auto] gap-2">
                        <FormField control={form.control} name="name" render={({ field }) => (<FormItem><FormLabel>Название узора</FormLabel><FormControl><Input placeholder="Галактический вихрь" {...field} /></FormControl><FormMessage /></FormItem>)} />
                        <FormField control={form.control} name="rarityPercent" render={({ field }) => (<FormItem><FormLabel>Редкость (%)</FormLabel><FormControl><Input type="number" placeholder="10" {...field} value={field.value ?? ''} className="w-24 hide-number-arrows" /></FormControl><FormMessage /></FormItem>)} />
                    </div>
                    
                    <FormField control={form.control} name="svgCode" render={({ field }) => (<FormItem><FormLabel>SVG код</FormLabel><FormControl>
                         <Textarea 
                            placeholder="<svg>...</svg> или перетащите файл" 
                            {...field} 
                            className="font-mono text-xs" 
                            rows={5} 
                            onDrop={(e) => handleDrop(e, 'svgCode')}
                         />
                    </FormControl><FormMessage /></FormItem>)} />
                     <FormField control={form.control} name="iconSvgCode" render={({ field }) => (<FormItem><FormLabel>Svg Path (иконка)</FormLabel><FormControl>
                         <Textarea 
                             placeholder="<path>...</path> или перетащите файл" 
                             {...field} 
                             className="font-mono text-xs" 
                             rows={3}
                             onDrop={(e) => handleDrop(e, 'iconSvgCode')}
                         />
                    </FormControl><FormMessage /></FormItem>)} />

                    <Button type="button" variant="outline" onClick={applyVortexTemplate}><Wand2 className="mr-2 h-4 w-4" />Применить пресет 'Вихрь'</Button>
                    <div className="flex items-center gap-2"><Button type="button" variant="outline" size="sm" onClick={addInstance}><PlusCircle className="mr-2 h-4 w-4" />Добавить</Button>{selectedInstanceIndex !== -1 && (<Button type="button" variant="destructive" size="sm" onClick={() => remove(selectedInstanceIndex)}>Удалить</Button>)}</div>
                    <div className="space-y-1 border rounded-md p-1 h-32 overflow-y-auto">{fields.length > 0 ? fields.map((field, index) => (<Button key={field.id} type="button" variant={selectedInstanceIndex === index ? 'secondary' : 'ghost'} className="w-full justify-start text-sm h-8" onClick={() => setSelectedInstanceId(field.id)}>Экземпляр #{index + 1}</Button>)) : <p className="text-xs text-muted-foreground text-center py-4">Добавьте экземпляр</p>}</div>
                    {selectedInstanceIndex !== -1 && (<Card className="bg-card/50 p-4 space-y-4">
                        <h4 className="font-semibold text-center">Настройки экземпляра #{selectedInstanceIndex + 1}</h4>
                        <Controller name={`instances.${selectedInstanceIndex}.scale`} control={form.control} render={({ field }) => <div className="space-y-1"><div className="flex justify-between items-center"><Label>Масштаб</Label><span className="text-xs text-muted-foreground">{field.value}</span></div><Slider value={[field.value]} onValueChange={(v) => field.onChange(v[0])} min={1} max={200} step={1} /></div>} />
                        <Controller name={`instances.${selectedInstanceIndex}.positionX`} control={form.control} render={({ field }) => <div className="space-y-1"><div className="flex justify-between items-center"><Label>Позиция X</Label><span className="text-xs text-muted-foreground">{field.value}</span></div><Slider value={[field.value]} onValueChange={(v) => field.onChange(v[0])} min={0} max={768} step={1} /></div>} />
                        <Controller name={`instances.${selectedInstanceIndex}.positionY`} control={form.control} render={({ field }) => <div className="space-y-1"><div className="flex justify-between items-center"><Label>Позиция Y</Label><span className="text-xs text-muted-foreground">{field.value}</span></div><Slider value={[field.value]} onValueChange={(v) => field.onChange(v[0])} min={0} max={768} step={1} /></div>} />
                        <Controller name={`instances.${selectedInstanceIndex}.opacity`} control={form.control} render={({ field }) => <div className="space-y-1"><div className="flex justify-between items-center"><Label>Прозрачность</Label><span className="text-xs text-muted-foreground">{field.value.toFixed(2)}</span></div><Slider value={[field.value]} onValueChange={(v) => field.onChange(v[0])} min={0} max={1} step={0.05} /></div>} />
                        <Controller name={`instances.${selectedInstanceIndex}.rotation`} control={form.control} render={({ field }) => <div className="space-y-1"><div className="flex justify-between items-center"><Label>Вращение</Label><span className="text-xs text-muted-foreground">{field.value}</span></div><Slider value={[field.value]} onValueChange={(v) => field.onChange(v[0])} min={-360} max={360} step={1} /></div>} />
                    </Card>)}
                    <DialogFooter className="pt-4 sticky bottom-0 bg-background"><DialogClose asChild><Button type="button" variant="outline">Отмена</Button></DialogClose><Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting && <Loader2 className="animate-spin mr-2" />}Сохранить</Button></DialogFooter>
                </div>
            </form></Form>
        </DialogContent></Dialog>
    );
};

export default function ManageAssetsPage() {
    const { currentUser, loading: authLoading } = useAuth();
    const router = useRouter();
    const { toast } = useToast();
    const [isLoading, setIsLoading] = useState(true);
    const [isAuthorized, setIsAuthorized] = useState(false);
    
    // Data states
    const [backgrounds, setBackgrounds] = useState<Background[]>([]);
    const [patterns, setPatterns] = useState<Pattern[]>([]);
    const [animatedAssets, setAnimatedAssets] = useState<AnimatedAsset[]>([]);
    
    // Modal states
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [modalType, setModalType] = useState<'background' | 'pattern' | 'animation'>('background');
    const [selectedAsset, setSelectedAsset] = useState<Background | Pattern | AnimatedAsset | null>(null);

    // Animation view states
    const [animationView, setAnimationView] = useState<'collections' | 'models'>('collections');
    const [selectedCollection, setSelectedCollection] = useState<{name: string, models: AnimatedAsset[]} | null>(null);
    const [searchQuery, setSearchQuery] = useState('');

    const loadAssets = useCallback(async () => {
        setIsLoading(true);
        try {
            const [bgSnap, patternsSnap, animSnap] = await Promise.all([
                getDocs(query(collection(db, 'backgrounds'), orderBy('createdAt', 'desc'))),
                getDocs(query(collection(db, 'patterns'), orderBy('createdAt', 'desc'))),
                getDocs(query(collection(db, 'animated_assets'), orderBy('createdAt', 'desc'))),
            ]);
            setBackgrounds(bgSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Background)));
            setPatterns(patternsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Pattern)));
            setAnimatedAssets(animSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as AnimatedAsset)));
        } catch (error) { toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось загрузить ассеты.' }); }
        finally { setIsLoading(false); }
    }, [toast]);

    useEffect(() => {
        if (authLoading) return;
        if (!currentUser) { router.push('/login'); return; }
        const checkRoleAndFetch = async () => {
            const userDocRef = doc(db, 'users', currentUser.uid);
            const docSnap = await getDoc(userDocRef);
            if (docSnap.exists() && docSnap.data().role === 'owner') { setIsAuthorized(true); loadAssets(); }
            else { router.push('/'); }
        };
        checkRoleAndFetch();
    }, [currentUser, authLoading, router, loadAssets]);

    const handleAddClick = (type: 'background' | 'pattern' | 'animation') => { setModalType(type); setSelectedAsset(null); setIsModalOpen(true); };
    const handleEditClick = (type: 'background' | 'pattern' | 'animation', asset: any) => { setModalType(type); setSelectedAsset(asset); setIsModalOpen(true); };

    const handleSaveAsset = async (data: any) => {
        try {
            const collectionNameMap = { background: 'backgrounds', pattern: 'patterns', animation: 'animated_assets' };
            const collectionName = collectionNameMap[modalType];
            
            let dataToSave;
            if (modalType === 'animation') {
                dataToSave = { 
                    ...data, 
                    modelName_lowercase: data.modelName.toLowerCase().replace(/\s+/g, '_')
                };
            } else {
                dataToSave = { 
                    ...data, 
                    name_lowercase: data.name.toLowerCase().replace(/\s+/g, '_')
                };
            }

            if (selectedAsset) await setDoc(doc(db, collectionName, selectedAsset.id), dataToSave, { merge: true });
            else await addDoc(collection(db, collectionName), { ...dataToSave, createdAt: serverTimestamp() });

            toast({ title: 'Успешно!', description: 'Ассет сохранен.' });
            loadAssets();
        } catch (error) { toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось сохранить ассет.' }); }
    };

    const handleDeleteAsset = async (type: 'background' | 'pattern' | 'animation', id: string) => {
        try {
            const collectionNameMap = { background: 'backgrounds', pattern: 'patterns', animation: 'animated_assets' };
            await deleteDoc(doc(db, collectionNameMap[type], id));
            toast({ title: 'Успешно!', description: 'Ассет удален.' });
            loadAssets();
        } catch (error) { toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось удалить ассет.' }); }
    };
    
    const collections = useMemo(() => {
        const grouped = animatedAssets.reduce((acc, asset) => {
            const { collectionName } = asset;
            if (!acc[collectionName]) acc[collectionName] = [];
            acc[collectionName].push(asset);
            return acc;
        }, {} as Record<string, AnimatedAsset[]>);

        return Object.entries(grouped).map(([name, models]) => ({ name, models: models.sort((a,b) => a.modelName.localeCompare(b.modelName)) }));
    }, [animatedAssets]);

    const filteredCollections = useMemo(() => {
        if (!searchQuery) return collections;
        const q = searchQuery.toLowerCase().replace(/^#/, '');
        return collections.filter(c => c.name.toLowerCase().includes(q));
    }, [collections, searchQuery]);

    const handleSelectCollection = (collection: {name: string, models: AnimatedAsset[]}) => {
        setSelectedCollection(collection);
        setAnimationView('models');
    }

    const renderAssetGrid = (assets: any[], type: 'background' | 'pattern') => (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {assets.map(asset => {
                const imageUrl = asset.svgCode ? svgToDataUrl(asset.svgCode) : '';
                return (<Card key={asset.id} className="group relative overflow-hidden"><CardContent className="p-0 aspect-square">
                    {imageUrl ? <div className="w-full h-full bg-cover bg-center" style={{ backgroundImage: `url("${imageUrl}")` }} /> : <div className="w-full h-full bg-muted flex items-center justify-center"><ImageIcon className="w-10 h-10 text-muted-foreground" /></div>}
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"><div className="flex gap-2">
                        <Button size="sm" variant="secondary" onClick={() => handleEditClick(type, asset)}>Изм.</Button>
                        <AlertDialog><AlertDialogTrigger asChild><Button size="sm" variant="destructive">Удл.</Button></AlertDialogTrigger>
                            <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Вы уверены?</AlertDialogTitle><AlertDialogDescription>Это действие удалит "{asset.name}" навсегда.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Отмена</AlertDialogCancel><AlertDialogAction onClick={() => handleDeleteAsset(type, asset.id)}>Удалить</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
                        </AlertDialog>
                    </div></div>
                </CardContent><div className="absolute bottom-0 left-0 right-0 p-2 bg-gradient-to-t from-black/80 to-transparent"><p className="text-white text-sm font-semibold truncate">{asset.name}</p></div></Card>);
            })}
        </div>
    );
    
    const existingCollections = useMemo(() => Array.from(new Set(animatedAssets.map(a => a.collectionName))), [animatedAssets]);

    if (isLoading || authLoading) return <AppLayout><div className="max-w-4xl mx-auto"><Skeleton className="h-9 w-48 mb-4" /><Skeleton className="h-64 w-full" /></div></AppLayout>;
    if (!isAuthorized) return null;

    const renderAnimationsContent = () => {
        if (animationView === 'models' && selectedCollection) {
            return (
                <div>
                     <div className="flex justify-between items-center mb-4">
                        <Button variant="ghost" onClick={() => setAnimationView('collections')}><ArrowLeft className="mr-2 h-4 w-4" />Назад к коллекциям</Button>
                        <h3 className="text-lg font-semibold">{selectedCollection.name} ({selectedCollection.models.length})</h3>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                        {selectedCollection.models.map(asset => (
                            <Card key={asset.id} className="group relative overflow-hidden">
                                <CardContent className="p-0 aspect-square"><TgsPlayer dataUrl={asset.tgsUrl} /></CardContent>
                                <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                    <div className="flex gap-2">
                                        <Button size="sm" variant="secondary" onClick={() => handleEditClick('animation', asset)}>Изм.</Button>
                                        <AlertDialog>
                                            <AlertDialogTrigger asChild><Button size="sm" variant="destructive">Удл.</Button></AlertDialogTrigger>
                                            <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Вы уверены?</AlertDialogTitle><AlertDialogDescription>Это действие удалит модель "{asset.modelName}" навсегда.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Отмена</AlertDialogCancel><AlertDialogAction onClick={() => handleDeleteAsset('animation', asset.id)}>Удалить</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
                                        </AlertDialog>
                                    </div>
                                </div>
                                <div className="absolute bottom-0 left-0 right-0 p-2 bg-gradient-to-t from-black/80 to-transparent"><p className="text-white text-sm font-semibold truncate">{asset.modelName}</p></div>
                            </Card>
                        ))}
                    </div>
                </div>
            )
        }
        
        return (
            <div>
                 <div className="flex justify-between items-center mb-4">
                    <div className="relative flex-grow max-w-sm">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                        <Input value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Поиск по коллекциям..." className="pl-9" />
                        {searchQuery && <Button variant="ghost" size="icon" className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7" onClick={() => setSearchQuery('')}><X className="w-4 h-4" /></Button>}
                    </div>
                    <Button onClick={() => handleAddClick('animation')}><PlusCircle className="mr-2 h-4 w-4" />Добавить</Button>
                </div>
                {filteredCollections.length > 0 ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                        {filteredCollections.map(collection => (
                             <Card key={collection.name} className="group relative overflow-hidden cursor-pointer" onClick={() => handleSelectCollection(collection)}>
                                <CardContent className="p-0 aspect-square"><TgsPlayer dataUrl={collection.models[0].tgsUrl} /></CardContent>
                                <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity" />
                                <div className="absolute bottom-0 left-0 right-0 p-2 bg-gradient-to-t from-black/80 to-transparent"><p className="text-white text-sm font-semibold truncate">{collection.name}</p></div>
                            </Card>
                        ))}
                    </div>
                ) : <div className="p-10 text-center bg-muted/50 rounded-lg text-muted-foreground"><p>Коллекции не найдены.</p></div>}
            </div>
        );
    }

    return (<AppLayout>
        <div className="max-w-6xl mx-auto">
            <Button variant="ghost" onClick={() => router.push('/admin')} className="mb-4"><ArrowLeft className="mr-2 h-4 w-4" />Назад в админ-панель</Button>
            <Card className="bg-card/80">
                <CardHeader><CardTitle>Управление ассетами</CardTitle><CardDescription>Добавляйте и редактируйте ассеты для кастомизации NFT.</CardDescription></CardHeader>
                <CardContent><Tabs defaultValue="animations">
                    <TabsList className="grid w-full grid-cols-3">
                        <TabsTrigger value="animations"><Film className="mr-2 h-4 w-4" />Анимации</TabsTrigger>
                        <TabsTrigger value="backgrounds"><ImageIcon className="mr-2 h-4 w-4" />Фоны</TabsTrigger>
                        <TabsTrigger value="patterns"><Sparkles className="mr-2 h-4 w-4" />Узоры</TabsTrigger>
                    </TabsList>
                    <TabsContent value="animations" className="mt-6">{renderAnimationsContent()}</TabsContent>
                    <TabsContent value="backgrounds" className="mt-6"><div className="flex justify-between items-center mb-4"><h3 className="text-lg font-semibold">Список фонов ({backgrounds.length})</h3><Button onClick={() => handleAddClick('background')}><PlusCircle className="mr-2 h-4 w-4" />Добавить фон</Button></div>{backgrounds.length > 0 ? renderAssetGrid(backgrounds, 'background') : <div className="p-10 text-center bg-muted/50 rounded-lg text-muted-foreground"><p>Фоны не найдены.</p></div>}</TabsContent>
                    <TabsContent value="patterns" className="mt-6"><div className="flex justify-between items-center mb-4"><h3 className="text-lg font-semibold">Список узоров ({patterns.length})</h3><Button onClick={() => handleAddClick('pattern')}><PlusCircle className="mr-2 h-4 w-4" />Добавить узор</Button></div>{patterns.length > 0 ? renderAssetGrid(patterns, 'pattern') : <div className="p-10 text-center bg-muted/50 rounded-lg text-muted-foreground"><p>Узоры не найдены.</p></div>}</TabsContent>
                </Tabs></CardContent>
            </Card>
        </div>
        {modalType === 'background' ? <BackgroundModal isOpen={isModalOpen} onOpenChange={setIsModalOpen} onSave={handleSaveAsset} asset={selectedAsset as Background | null} /> :
         modalType === 'pattern' ? <PatternModal isOpen={isModalOpen} onOpenChange={setIsModalOpen} onSave={handleSaveAsset} asset={selectedAsset as Pattern | null} /> :
         <AnimationModal isOpen={isModalOpen} onOpenChange={setIsModalOpen} onSave={handleSaveAsset} asset={selectedAsset as AnimatedAsset | null} existingCollections={existingCollections} />}
    </AppLayout>);
}

    
