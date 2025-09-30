
'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useToast } from '@/hooks/use-toast';
import AppLayout from '@/components/AppLayout';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, CreditCard, Loader2, Percent, Coins, Link } from 'lucide-react';
import type { PaymentDetails } from '@/types/premium';

const cardDetailsSchema = z.object({
  cardNumber: z.string().min(19, "Номер карты должен содержать 16 цифр.").max(19, "Номер карты должен содержать 16 цифр."),
  cardHolderName: z.string().min(3, "Имя владельца обязательно."),
  cardType: z.enum(['HUMO', 'UZCARD', 'VISA'], { required_error: 'Нужно выбрать тип карты.' }),
});

const feeSettingsSchema = z.object({
    transferFee: z.coerce.number().min(0, "Комиссия не может быть отрицательной."),
});

const botLinksSchema = z.object({
    mainBotUrl: z.string().url("Неверная ссылка."),
    testBotUrl: z.string().url("Неверная ссылка."),
});

type CardDetailsFormValues = z.infer<typeof cardDetailsSchema>;
type FeeSettingsFormValues = z.infer<typeof feeSettingsSchema>;
type BotLinksFormValues = z.infer<typeof botLinksSchema>;

const formatCardNumber = (value: string): string => {
  const cleaned = value.replace(/\D/g, '');
  const matches = cleaned.match(/(\d{1,4})/g);
  return matches ? matches.join(' ').slice(0, 19) : '';
};


export default function CardDetailsPage() {
  const { currentUser, loading: authLoading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const cardForm = useForm<CardDetailsFormValues>({
    resolver: zodResolver(cardDetailsSchema),
    defaultValues: { cardNumber: '', cardHolderName: '', cardType: 'UZCARD' },
  });
  
  const feeForm = useForm<FeeSettingsFormValues>({
      resolver: zodResolver(feeSettingsSchema),
      defaultValues: { transferFee: 2.7 },
  });

  const botLinksForm = useForm<BotLinksFormValues>({
      resolver: zodResolver(botLinksSchema),
      defaultValues: { mainBotUrl: 'https://t.me/bot/start?startapp=', testBotUrl: 'https://t.me/test_bot/start?startapp=' },
  });

  const loadAllSettings = useCallback(async () => {
    setIsLoading(true);
    try {
        const paymentDetailsRef = doc(db, 'settings', 'paymentDetails');
        const feesRef = doc(db, 'settings', 'fees');
        const botLinksRef = doc(db, 'settings', 'botLinks');
        
        const [paymentSnap, feesSnap, botLinksSnap] = await Promise.all([
            getDoc(paymentDetailsRef),
            getDoc(feesRef),
            getDoc(botLinksRef)
        ]);

        if (paymentSnap.exists()) {
            cardForm.reset(paymentSnap.data() as CardDetailsFormValues);
        }
        if (feesSnap.exists()) {
            feeForm.reset(feesSnap.data() as FeeSettingsFormValues);
        }
        if (botLinksSnap.exists()) {
            botLinksForm.reset(botLinksSnap.data() as BotLinksFormValues);
        }
    } catch (error) {
        console.error("Error loading settings:", error);
        toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось загрузить настройки.' });
    } finally {
        setIsLoading(false);
    }
  }, [cardForm, feeForm, botLinksForm, toast]);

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
                loadAllSettings();
            } else {
                router.push('/');
            }
        } catch (error) {
            console.error("Authorization check failed:", error);
            router.push('/');
        }
    };
    checkRoleAndFetch();
  }, [currentUser, authLoading, router, loadAllSettings]);

  const onCardSubmit = async (data: CardDetailsFormValues) => {
    try {
        const docRef = doc(db, 'settings', 'paymentDetails');
        await setDoc(docRef, data, { merge: true });
        toast({ title: 'Успешно!', description: 'Реквизиты для оплаты были сохранены.' });
    } catch (error) {
        console.error("Error saving card details:", error);
        toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось сохранить реквизиты.' });
    }
  };
  
  const onFeeSubmit = async (data: FeeSettingsFormValues) => {
    try {
        const docRef = doc(db, 'settings', 'fees');
        await setDoc(docRef, data, { merge: true });
        toast({ title: 'Успешно!', description: 'Настройки комиссий были сохранены.' });
    } catch (error) {
        console.error("Error saving fee settings:", error);
        toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось сохранить комиссии.' });
    }
  };
  
  const onBotLinksSubmit = async (data: BotLinksFormValues) => {
    try {
        const docRef = doc(db, 'settings', 'botLinks');
        await setDoc(docRef, data, { merge: true });
        toast({ title: 'Успешно!', description: 'Ссылки на ботов были сохранены.' });
    } catch (error) {
        console.error("Error saving bot links:", error);
        toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось сохранить ссылки.' });
    }
  };

  if (authLoading || isLoading) {
    return (
        <AppLayout>
            <div className="max-w-xl mx-auto space-y-8">
                <div>
                    <Skeleton className="h-9 w-48 mb-4" />
                    <Card className="bg-card/80"><CardContent className="p-6"><Skeleton className="h-48 w-full" /></CardContent></Card>
                </div>
                <div>
                    <Card className="bg-card/80"><CardContent className="p-6"><Skeleton className="h-24 w-full" /></CardContent></Card>
                </div>
                 <div>
                    <Card className="bg-card/80"><CardContent className="p-6"><Skeleton className="h-36 w-full" /></CardContent></Card>
                </div>
            </div>
        </AppLayout>
    );
  }

  if (!isAuthorized) return null;

  return (
    <AppLayout>
        <div className="max-w-xl mx-auto space-y-8">
            <div>
                <Button variant="ghost" onClick={() => router.push('/admin')} className="mb-4">
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Назад в админ-панель
                </Button>
                <Card className="bg-card/80">
                    <CardHeader>
                        <CardTitle className="text-2xl flex items-center gap-2"><CreditCard className="text-primary"/>Реквизиты для оплаты</CardTitle>
                        <CardDescription>Эти данные будут отображаться пользователям при покупке ботов.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Form {...cardForm}>
                            <form onSubmit={cardForm.handleSubmit(onCardSubmit)} className="space-y-6">
                                <FormField
                                    control={cardForm.control}
                                    name="cardType"
                                    render={({ field }) => (
                                        <FormItem className="space-y-3"><FormLabel>Тип карты</FormLabel><FormControl>
                                            <RadioGroup onValueChange={field.onChange} defaultValue={field.value} className="grid grid-cols-3 gap-4">
                                                <FormItem><RadioGroupItem value="HUMO" id="humo" className="peer sr-only" /><FormLabel htmlFor="humo" className="flex items-center justify-center rounded-md border-2 border-muted bg-popover p-4 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary">HUMO</FormLabel></FormItem>
                                                <FormItem><RadioGroupItem value="UZCARD" id="uzcard" className="peer sr-only" /><FormLabel htmlFor="uzcard" className="flex items-center justify-center rounded-md border-2 border-muted bg-popover p-4 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary">UZCARD</FormLabel></FormItem>
                                                <FormItem><RadioGroupItem value="VISA" id="visa" className="peer sr-only" /><FormLabel htmlFor="visa" className="flex items-center justify-center rounded-md border-2 border-muted bg-popover p-4 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary">VISA</FormLabel></FormItem>
                                            </RadioGroup>
                                        </FormControl><FormMessage /></FormItem>
                                    )}
                                />
                                <FormField
                                    control={cardForm.control}
                                    name="cardNumber"
                                    render={({ field }) => (<FormItem><FormLabel>Номер карты</FormLabel><FormControl>
                                        <Controller name="cardNumber" control={cardForm.control} render={({ field: { onChange, ...restField } }) => (
                                            <Input placeholder="8600 1234 5678 9012" {...restField} onChange={(e) => { const formattedValue = formatCardNumber(e.target.value); onChange(formattedValue); }}/>
                                        )}/></FormControl><FormMessage /></FormItem>
                                    )}
                                />
                                <FormField control={cardForm.control} name="cardHolderName" render={({ field }) => (<FormItem><FormLabel>Имя владельца карты (латиницей)</FormLabel><FormControl><Input placeholder="IVAN IVANOV" {...field} /></FormControl><FormMessage /></FormItem>)} />
                                <Button type="submit" disabled={cardForm.formState.isSubmitting} className="w-full">
                                    {cardForm.formState.isSubmitting ? <Loader2 className="animate-spin" /> : 'Сохранить реквизиты'}
                                </Button>
                            </form>
                        </Form>
                    </CardContent>
                </Card>
            </div>
            
            <div>
                 <Card className="bg-card/80">
                    <CardHeader>
                        <CardTitle className="text-2xl flex items-center gap-2"><Percent className="text-primary"/>Комиссии</CardTitle>
                        <CardDescription>Управление комиссиями на торговой площадке и за переводы.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Form {...feeForm}>
                            <form onSubmit={feeForm.handleSubmit(onFeeSubmit)} className="space-y-6">
                               <div className="grid grid-cols-1 gap-4">
                                     <FormField
                                        control={feeForm.control}
                                        name="transferFee"
                                        render={({ field }) => (<FormItem><FormLabel>Комиссия за продажу и перевод NFT (UZS-COIN)</FormLabel><FormControl><Input type="number" step="0.1" placeholder="2.7" {...field} /></FormControl><FormMessage /></FormItem>)}
                                    />
                               </div>
                                <Button type="submit" disabled={feeForm.formState.isSubmitting} className="w-full">
                                    {feeForm.formState.isSubmitting ? <Loader2 className="animate-spin" /> : 'Сохранить комиссии'}
                                </Button>
                            </form>
                        </Form>
                    </CardContent>
                </Card>
            </div>

            <div>
                 <Card className="bg-card/80">
                    <CardHeader>
                        <CardTitle className="text-2xl flex items-center gap-2"><Link className="text-primary"/>Ссылки для приглашений</CardTitle>
                        <CardDescription>Эти ссылки будут использоваться для отслеживания переходов.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Form {...botLinksForm}>
                            <form onSubmit={botLinksForm.handleSubmit(onBotLinksSubmit)} className="space-y-6">
                                <FormField
                                    control={botLinksForm.control}
                                    name="mainBotUrl"
                                    render={({ field }) => (<FormItem><FormLabel>Основной бот</FormLabel><FormControl><Input placeholder="https://t.me/bot/start?startapp=" {...field} /></FormControl><FormMessage /></FormItem>)}
                                />
                                <FormField
                                    control={botLinksForm.control}
                                    name="testBotUrl"
                                    render={({ field }) => (<FormItem><FormLabel>Тестовый бот</FormLabel><FormControl><Input placeholder="https://t.me/test_bot/start?startapp=" {...field} /></FormControl><FormMessage /></FormItem>)}
                                />
                                <Button type="submit" disabled={botLinksForm.formState.isSubmitting} className="w-full">
                                    {botLinksForm.formState.isSubmitting ? <Loader2 className="animate-spin" /> : 'Сохранить ссылки'}
                                </Button>
                            </form>
                        </Form>
                    </CardContent>
                </Card>
            </div>

        </div>
    </AppLayout>
  );
}
