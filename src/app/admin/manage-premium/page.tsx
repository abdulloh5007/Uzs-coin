
'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useForm, useFieldArray, useWatch, FormProvider, useFormContext } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { useToast } from '@/hooks/use-toast';
import AppLayout from '@/components/AppLayout';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, PlusCircle, Trash2, Loader2, Crown, Settings, UploadCloud } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import pako from 'pako';
import Lottie from 'lottie-react';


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
        return <Crown className="w-8 h-8 text-primary"/>;
    }

    return <div className={cn("w-12 h-12", className)}><Lottie animationData={animationData} loop={true} /></div>
};


const premiumOptionSchema = z.object({
  id: z.string().min(1, "ID обязателен (напр. 'week', 'month')."),
  label: z.string().min(1, "Название обязательно."),
  days: z.coerce.number().int().positive("Количество дней должно быть целым положительным числом."),
  price: z.coerce.number().positive("Цена должна быть положительным числом."),
  discount: z.coerce.number().int().min(0).max(99).optional(),
});

const premiumConfigSchema = z.object({
  options: z.array(premiumOptionSchema).min(1, "Нужен как минимум один вариант подписки."),
  animationUrl: z.string().nullable().optional(),
});

type PremiumConfigFormValues = z.infer<typeof premiumConfigSchema>;
export type PremiumOption = z.infer<typeof premiumOptionSchema>;

const MAX_FILE_SIZE = 2000000; // 2MB
const BASE_PRICE_PER_7_DAYS = 50;


const PremiumOptionForm: React.FC<{
    index: number;
    control: any; // React Hook Form control object
    remove: (index: number) => void;
}> = ({ index, control, remove }) => {
    
    const watchedDays = useWatch({ control, name: `options.${index}.days` });
    const watchedDiscount = useWatch({ control, name: `options.${index}.discount` });
    const { setValue } = useFormContext();

    useEffect(() => {
        const days = Number(watchedDays);
        if (isNaN(days) || days <= 0) return;

        const discount = Number(watchedDiscount || 0);
        const pricePerDay = BASE_PRICE_PER_7_DAYS / 7;
        const rawPrice = pricePerDay * days;
        const finalPrice = Math.round(rawPrice * (1 - discount / 100));
        setValue(`options.${index}.price`, finalPrice, { shouldValidate: true });
        
    }, [watchedDays, watchedDiscount, index, setValue]);


    return (
        <Card className="p-4 bg-card/50 relative">
          <div className="grid grid-cols-2 gap-4">
            <FormField control={control} name={`options.${index}.label`} render={({ field }) => (
              <FormItem><FormLabel>Название</FormLabel><FormControl><Input placeholder="1 неделя" {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={control} name={`options.${index}.id`} render={({ field }) => (
              <FormItem><FormLabel>ID</FormLabel><FormControl><Input placeholder="week" {...field} /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={control} name={`options.${index}.days`} render={({ field }) => (
              <FormItem><FormLabel>Длительность (дни)</FormLabel><FormControl><Input type="number" placeholder="7" {...field} className="hide-number-arrows" /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={control} name={`options.${index}.discount`} render={({ field }) => (
              <FormItem><FormLabel>Скидка (%)</FormLabel><FormControl><Input type="number" placeholder="0" {...field} value={field.value ?? ''} className="hide-number-arrows" /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={control} name={`options.${index}.price`} render={({ field }) => (
              <FormItem className="col-span-2"><FormLabel>Итоговая цена (UZS-COIN)</FormLabel><FormControl><Input type="number" placeholder="50" {...field} disabled className="bg-input/80 hide-number-arrows" /></FormControl><FormMessage /></FormItem>
            )} />
          </div>
          <Button type="button" variant="destructive" size="icon" className="absolute top-2 right-2 h-7 w-7" onClick={() => remove(index)}>
            <Trash2 className="w-4 h-4" />
          </Button>
        </Card>
    );
}

const PremiumSettingsModal: React.FC<{
  config: PremiumConfigFormValues;
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: PremiumConfigFormValues) => Promise<void>;
}> = ({ config, isOpen, onClose, onSave }) => {

  const [isDragging, setIsDragging] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const form = useForm<PremiumConfigFormValues>({
    resolver: zodResolver(premiumConfigSchema),
    defaultValues: config,
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "options",
  });

  useEffect(() => {
    form.reset(config);
    setPreviewUrl(config.animationUrl || null);
  }, [config, form, isOpen]);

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

  const onSubmit = async (data: PremiumConfigFormValues) => {
    await onSave(data);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Настроить Premium подписку</DialogTitle>
        </DialogHeader>
        <FormProvider {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 pt-4 max-h-[70vh] overflow-y-auto pr-2">
            <div
                onClick={() => fileInputRef.current?.click()}
                 onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(true); }}
                 onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsDragging(false); }}
                 onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                 onDrop={handleDrop}
                className={cn("aspect-video w-full rounded-lg border-2 border-dashed flex items-center justify-center cursor-pointer transition-colors relative bg-muted/20", isDragging ? "border-primary bg-primary/10" : "hover:border-primary/50")}
            >
                <input type="file" ref={fileInputRef} className="hidden" accept=".tgs,application/gzip" onChange={(e) => handleFileSelect(e.target.files?.[0])} />
                {previewUrl ? <TgsPlayer dataUrl={previewUrl} className="p-4 w-1/2 h-1/2" /> : (
                    <div className="text-center text-muted-foreground p-4"><UploadCloud className="mx-auto h-12 w-12" /><p className="mt-2 font-semibold">Перетащите или нажмите для выбора TGS</p></div>
                )}
            </div>

            {fields.map((item, index) => (
              <PremiumOptionForm key={item.id} index={index} control={form.control} remove={remove} />
            ))}
            <Button type="button" variant="outline" className="w-full" onClick={() => append({ id: `new_${fields.length}`, label: "", days: 0, price: 0, discount: 0 })}>
              <PlusCircle className="mr-2 h-4 w-4" /> Добавить вариант
            </Button>
            <DialogFooter className="pt-4 border-t sticky bottom-0 bg-background py-4">
              <DialogClose asChild><Button type="button" variant="outline">Отмена</Button></DialogClose>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? <Loader2 className="animate-spin" /> : 'Сохранить'}
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
};


export default function ManagePremiumPage() {
  const { currentUser, loading: authLoading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [config, setConfig] = useState<PremiumConfigFormValues>({ options: [], animationUrl: null });
  const [isModalOpen, setIsModalOpen] = useState(false);

  const loadConfig = useCallback(async () => {
    setIsLoading(true);
    try {
      const configRef = doc(db, 'settings', 'premiumConfig');
      const docSnap = await getDoc(configRef);
      if (docSnap.exists()) {
        setConfig(docSnap.data() as PremiumConfigFormValues);
      } else {
        // Set default if not exists
        const defaultConfig: PremiumConfigFormValues = { 
          options: [
            { id: 'month', label: '1 месяц', days: 30, price: 150, discount: 25 }, 
            { id: 'week', label: '1 неделя', days: 7, price: 50, discount: 0 }
          ],
          animationUrl: null,
        };
        await setDoc(configRef, defaultConfig);
        setConfig(defaultConfig);
      }
    } catch (error) {
      console.error("Error loading premium config:", error);
      toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось загрузить настройки Premium.' });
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
          loadConfig();
        } else {
          router.push('/');
        }
      } catch (error) {
        router.push('/');
      }
    };
    checkRoleAndFetch();
  }, [currentUser, authLoading, router, loadConfig]);

  const handleSave = async (data: PremiumConfigFormValues) => {
    try {
      await setDoc(doc(db, 'settings', 'premiumConfig'), data, { merge: true });
      toast({ title: 'Успешно!', description: 'Настройки Premium обновлены.' });
      loadConfig();
    } catch (error) {
      toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось сохранить настройки.' });
    }
  };

  if (isLoading || authLoading) {
    return <AppLayout><Skeleton className="h-64 w-full max-w-2xl mx-auto" /></AppLayout>;
  }

  if (!isAuthorized) return null;

  return (
    <AppLayout>
      <div className="max-w-2xl mx-auto">
        <Button variant="ghost" onClick={() => router.push('/admin')} className="mb-4">
          <ArrowLeft className="mr-2 h-4 w-4" />Назад
        </Button>
        <Card className="bg-card/80">
          <CardHeader>
            <CardTitle className="text-2xl flex items-center gap-2"><Crown className="text-primary"/>Настройки Premium</CardTitle>
            <CardDescription>Управляйте вариантами подписки, доступными для игроков, и их иконкой.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <TgsPlayer dataUrl={config.animationUrl} className="mx-auto w-24 h-24" />
            {config.options.map((option) => (
              <div key={option.id} className="p-4 rounded-lg bg-input/80 flex justify-between items-center">
                  <div>
                      <p className="font-bold text-lg text-foreground">{option.label}</p>
                      <p className="text-sm text-muted-foreground">{option.days} дней / {option.price} UZS-COIN / {option.discount || 0}% скидка</p>
                  </div>
              </div>
            ))}
             <Button className="w-full mt-4" onClick={() => setIsModalOpen(true)}>
                <Settings className="mr-2 h-4 w-4" /> Настроить
            </Button>
          </CardContent>
        </Card>
      </div>
      <PremiumSettingsModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        config={config}
        onSave={handleSave}
      />
    </AppLayout>
  );
}
