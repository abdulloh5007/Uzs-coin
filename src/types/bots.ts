
export interface ActiveBot {
    id: string; // Document ID of the BotConfig
    name: string;
    productionPerDay: number;
    animationUrl: string | null;
    startedAt: any; // Firestore Timestamp
    expiresAt: any; // Firestore Timestamp
    lastCollectedAt: any; // Firestore Timestamp
    accumulatedCoins: number;
    totalCollected: number;
    totalExpected: number;
}


export interface BotConfig {
    id?: string;
    name: string;
    pricePerDayUzsCoin: number; // Price in UZS-COIN
    productionPerDay: number; // Production in game coins
    discountPercent: number;
    animationUrl: string | null;
}
