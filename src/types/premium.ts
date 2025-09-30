import type { Timestamp } from 'firebase/firestore';

export interface PaymentDetails {
  cardNumber: string;
  cardHolderName: string;
  cardType: 'HUMO' | 'UZCARD' | 'VISA';
}

// For Bot purchases OR UZS-COIN Top-ups
export interface PaymentRequest {
  id: string; // Document ID
  userId: string;
  userNickname: string;
  userPhotoUrl: string | null;
  
  // Describes what is being purchased
  purchaseType: 'bot' | 'premium' | 'uzs_coin';
  
  // Bot-specific fields
  botId?: string;
  durationDays?: 1 | 5;
  
  // Premium-specific fields
  premiumDurationDays?: number;

  // UZS-COIN specific fields
  uzsCoinAmount?: number;

  amountPaid: number; // The real money amount paid by the user
  currencyPaid: 'UZS' | 'USD' | 'RUB'; // The currency the user paid in
  receiptImageUrl: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: Timestamp;
}

export interface PremiumOption {
  id: string;
  label: string;
  days: number;
  price: number;
  discount?: number;
}
