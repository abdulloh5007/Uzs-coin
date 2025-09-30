'use client';

import React, { useState, useEffect, useCallback } from 'react';
import useSWR from 'swr';
import { useAuth } from '@/context/AuthContext';
import { doc, getDoc, collection, addDoc, query, where, getDocs, Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { Coins, Loader2 } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import type { PaymentDetails, PaymentRequest } from '@/types/premium';
import { initHapticFeedback } from '@telegram-apps/sdk-react';

const fetchPaymentDetails = async (): Promise<PaymentDetails | null> => {
    const paymentDetailsRef = doc(db, 'settings', 'paymentDetails');
    const paymentDetailsSnap = await getDoc(paymentDetailsRef);
    return paymentDetailsSnap.exists() ? paymentDetailsSnap.data() as PaymentDetails : null;
};

const fetchPendingRequests = async ([, userId]: [string, string]): Promise<boolean> => {
    if (!userId) return false;
    const reqRef = collection(db, 'payment_requests');
    const q = query(reqRef, where('userId', '==', userId), where('status', '==', 'pending'));
    const pendingRequestsSnap = await getDocs(q);
    return !pendingRequestsSnap.empty;
};


const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => resolve((reader.result as string).split(',')[1]);
        reader.onerror = error => reject(error);
    });
};

const uploadToImgBB = async (base64Image: string): Promise<string> => {
    const apiKey = process.env.NEXT_PUBLIC_IMGBB_API_KEY;
    if (!apiKey) {
        throw new Error("Ключ API для ImgBB не найден. Пожалуйста, добавьте его в переменные окружения.");
    }
    const formData = new FormData();
    formData.append('image', base64Image);
    const response = await fetch(`https://api.imgbb.com/1/upload?key=${apiKey}`, {
        method: 'POST',
        body: formData,
    });
    const result = await response.json();
    if (result.success) {
        return result.data.display_url;
    } else {
        throw new Error(result.error?.message || "Не удалось загрузить изображение на ImgBB.");
    }
};

interface BuyModalState {
    isOpen: boolean;
    itemType: 'uzs_coin';
    uzsCoinAmount?: number;
    totalPrice?: number;
    currency?: Currency;
}

const MAX_FILE_SIZE_MB = 15;
const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const PaymentModal: React.FC<{
    modalState: BuyModalState;
    onOpenChange: (isOpen: boolean) => void;
    paymentDetails: PaymentDetails | null;
    onConfirm: (receiptFile: File) => void;
    isConfirming: boolean;
}> = ({ modalState, onOpenChange, paymentDetails, onConfirm, isConfirming }) => {
    const [receiptFile, setReceiptFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const { toast } = useToast();

    useEffect(() => {
        if (modalState.isOpen) {
            setReceiptFile(null);
            setPreview(null);
        }
    }, [modalState.isOpen]);

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
                toast({ variant: 'destructive', title: 'Неверный тип файла', description: 'Пожалуйста, выберите PNG, JPG или WEBP.' });
                return;
            }
            if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
                 toast({ variant: 'destructive', title: 'Файл слишком большой', description: `Максимальный размер файла: ${MAX_FILE_SIZE_MB}MB.` });
                return;
            }
            setReceiptFile(file);
            setPreview(URL.createObjectURL(file));
        }
    };

    const handleConfirmClick = () => {
        if (receiptFile) onConfirm(receiptFile);
    };

    if (!modalState.isOpen || !paymentDetails) return null;

    const formatCardNumber = (value: string): string => {
      const cleaned = value.replace(/\D/g, '');
      return cleaned.match(/(\d{1,4})/g)?.join(' ').slice(0, 19) || '';
    };

    return (
        <Dialog open={modalState.isOpen} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Покупка {modalState.uzsCoinAmount?.toLocaleString()} UZS-COIN</DialogTitle>
                    <DialogDescription>
                        Пожалуйста, оплатите {modalState.totalPrice?.toLocaleString()} {modalState.currency} на указанные реквизиты и загрузите чек.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    <Card><CardContent className="p-4 space-y-2 text-sm">
                        <p><strong>Тип карты:</strong> {paymentDetails.cardType}</p>
                        <p><strong>Номер:</strong> {formatCardNumber(paymentDetails.cardNumber)}</p>
                        <p><strong>Владелец:</strong> {paymentDetails.cardHolderName}</p>
                    </CardContent></Card>
                    <div>
                        <label htmlFor="receipt-upload" className="block text-sm font-medium text-foreground mb-2">Загрузите чек:</label>
                        <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-border border-dashed rounded-md">
                            <div className="space-y-1 text-center">
                                {preview ? <img src={preview} alt="Предпросмотр чека" className="mx-auto h-24 w-auto" /> : <Coins className="mx-auto h-12 w-12 text-muted-foreground" />}
                                <div className="flex text-sm text-muted-foreground">
                                    <label htmlFor="file-upload" className="relative cursor-pointer bg-background rounded-md font-medium text-primary hover:text-primary/80 focus-within:outline-none">
                                        <span>Выберите файл</span>
                                        <input id="file-upload" name="file-upload" type="file" className="sr-only" onChange={handleFileChange} accept={ACCEPTED_IMAGE_TYPES.join(',')} />
                                    </label>
                                    <p className="pl-1">или перетащите сюда</p>
                                </div>
                                <p className="text-xs text-muted-foreground">PNG, JPG, WEBP до {MAX_FILE_SIZE_MB}MB</p>
                            </div>
                        </div>
                    </div>
                </div>
                <DialogFooter>
                    <DialogClose asChild><Button variant="outline">Отмена</Button></DialogClose>
                    <Button onClick={handleConfirmClick} disabled={!receiptFile || isConfirming}>
                        {isConfirming ? <Loader2 className="animate-spin" /> : 'Отправить на проверку'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

type Currency = 'UZS' | 'USD' | 'RUB';
const CURRENCY_RATES = { USD: 12700, RUB: 145 };

const topUpPackages = [
    { uzsCoin: 20, uzsPrice: 2000 },
    { uzsCoin: 50, uzsPrice: 5000 },
    { uzsCoin: 100, uzsPrice: 10000 },
    { uzsCoin: 250, uzsPrice: 25000 },
    { uzsCoin: 500, uzsPrice: 50000 },
];

const makePrettyUsdPrice = (price: number): number => {
    const cents = Math.round(price * 100);
    const lastDigit = cents % 10;
    if (lastDigit === 0 || lastDigit === 9) {
        return price;
    }
    const roundedUpToNine = Math.ceil(cents / 10) * 10 - 1;
    return roundedUpToNine / 100;
};

export default function TopUpContent() {
    const { currentUser } = useAuth();
    const { toast } = useToast();
    const [isSubmitting, setIsSubmitting] = useState(false);
    
    const { data: paymentDetails, isLoading: isLoadingDetails } = useSWR('paymentDetails', fetchPaymentDetails);
    const { data: hasPendingRequest, isLoading: isLoadingRequests, mutate: mutateRequests } = useSWR(currentUser ? ['pendingRequests', currentUser.uid] : null, fetchPendingRequests);

    const [selectedCurrency, setSelectedCurrency] = useState<Currency>('UZS');
    const [buyModalState, setBuyModalState] = useState<BuyModalState>({ isOpen: false, itemType: 'uzs_coin' });
    
    const handleBuyTopUpClick = (state: Omit<BuyModalState, 'isOpen'>) => {
        if (hasPendingRequest) {
             toast({ title: 'У вас уже есть активный запрос', description: 'Дождитесь его обработки администратором.'});
             initHapticFeedback().notificationOccurred('warning')
             return;
        }
        setBuyModalState({ ...state, isOpen: true });
    };

    const handleConfirmPayment = async (receiptFile: File) => {
        if (!currentUser) return;
        setIsSubmitting(true);
        try {
            const base64String = await fileToBase64(receiptFile);
            const downloadURL = await uploadToImgBB(base64String);
            
            const request: Omit<PaymentRequest, 'id'> = {
                userId: currentUser.uid,
                userNickname: currentUser.displayName || 'Anonymous',
                userPhotoUrl: currentUser.photoURL,
                purchaseType: buyModalState.itemType,
                uzsCoinAmount: buyModalState.uzsCoinAmount,
                amountPaid: buyModalState.totalPrice!,
                currencyPaid: buyModalState.currency!,
                receiptImageUrl: downloadURL,
                status: 'pending',
                createdAt: Timestamp.now(),
            };
            
            await addDoc(collection(db, 'payment_requests'), request);

            toast({ title: 'Запрос отправлен!', description: 'Ваш запрос на пополнение будет рассмотрен администратором в ближайшее время.' });
            initHapticFeedback().notificationOccurred('success')
            setBuyModalState({ isOpen: false, itemType: 'uzs_coin' });
            mutateRequests(true, false); // Optimistic update
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Ошибка', description: error.message || 'Не удалось отправить запрос на оплату.' });
            initHapticFeedback().notificationOccurred('warning')
        } finally {
            setIsSubmitting(false);
        }
    };

    const isLoading = isLoadingDetails || isLoadingRequests;

    return (
        <div className="max-w-2xl mx-auto space-y-8">
            {/* <div className="text-left mb-4">
                <h2 className="text-2xl font-bold flex items-center gap-2">
                    <Coins className="w-7 h-7 text-primary"/> Пополнить баланс UZS-COIN
                </h2>
            </div> */}
            <div className="flex justify-center my-4">
                    <Tabs defaultValue="UZS" value={selectedCurrency} onValueChange={(val) => {setSelectedCurrency(val as Currency); initHapticFeedback().impactOccurred('rigid')}} className="w-auto">
                    <TabsList>
                        <TabsTrigger value="UZS">UZS</TabsTrigger>
                        <TabsTrigger value="USD">USD</TabsTrigger>
                        <TabsTrigger value="RUB">RUB</TabsTrigger>
                    </TabsList>
                </Tabs>
            </div>
            <div className="space-y-3">
                {topUpPackages.map(pkg => {
                    let priceText = '';
                    let price = pkg.uzsPrice;
                    switch (selectedCurrency) {
                        case 'USD':
                            let rawUsdPrice = pkg.uzsPrice / CURRENCY_RATES.USD;
                            price = makePrettyUsdPrice(rawUsdPrice);
                            priceText = `$${price.toFixed(2)}`;
                            break;
                        case 'RUB':
                            price = Math.ceil(pkg.uzsPrice / CURRENCY_RATES.RUB);
                            priceText = `${price.toLocaleString()} ₽`;
                            break;
                        default:
                            priceText = `${pkg.uzsPrice.toLocaleString()} сум`;
                    }
                    return (
                        <Card key={pkg.uzsCoin} className="bg-card/80">
                            <CardContent className="p-3 flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <Coins className="w-5 h-5 text-primary"/>
                                    <span className="font-bold text-lg">{pkg.uzsCoin.toLocaleString()}</span>
                                </div>
                                {isLoading ? (
                                    <Skeleton className="h-9 w-28" />
                                ) : (
                                    <Button 
                                        style={{minWidth: '120px'}}
                                        onClick={() => handleBuyTopUpClick({ 
                                            itemType: 'uzs_coin', 
                                            uzsCoinAmount: pkg.uzsCoin,
                                            totalPrice: price,
                                            currency: selectedCurrency,
                                        })}
                                        disabled={hasPendingRequest}
                                    >
                                        {hasPendingRequest ? 'Запрос в обработке' : priceText}
                                    </Button>
                                )}
                            </CardContent>
                        </Card>
                    );
                })}
            </div>
            <PaymentModal 
                modalState={buyModalState} 
                onOpenChange={(isOpen) => setBuyModalState(prev => ({ ...prev, isOpen }))} 
                paymentDetails={paymentDetails}
                onConfirm={handleConfirmPayment}
                isConfirming={isSubmitting}
            />
        </div>
    );
}