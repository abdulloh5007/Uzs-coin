
'use client';

import React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Coins } from 'lucide-react';
import QRCode from 'qrcode.react';

export default function WelcomePage() {
    const botUrl = "https://t.me/uzscoinweb_bot?startapp=from-website";

    return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-background to-indigo-900/50 p-4">
            <Card className="w-full max-w-md bg-card/80 border-border/50 shadow-xl text-center">
                <CardHeader>
                    <div className="mx-auto mb-4 flex items-center justify-center">
                        <Coins className="w-12 h-12 text-primary" />
                    </div>
                    <CardTitle className="text-2xl font-bold text-foreground">Добро пожаловать в UZSCOIN</CardTitle>
                    <CardDescription className="text-muted-foreground">Чтобы начать играть, откройте приложение в Telegram. А так же можете просканировать этот qr-code чтобы перейти</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col items-center gap-6">
                    <div className="p-4 bg-white rounded-lg">
                        <QRCode
                            value={botUrl}
                            size={192}
                            level={"H"}
                            includeMargin={false}
                        />
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
