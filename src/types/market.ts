
import type { Timestamp } from 'firebase/firestore';
import { NftType } from '@/data/nft-types';
import type { NftViewSettings, ViewSettingsCollection } from './collections';

export interface NftData {
  id: string; // Firestore document ID of the NFT definition
  name: string;
  copyNumber?: number; // Added this
  imageUrl?: string;
  collectionName: string;
  contractAddress: string;
  type: NftType;
  patternAssetId?: string;
  backgroundAssetId?: string;
  animationAssetId?: string; // Added this
}

export interface Report {
    id: string;
    listingId: string;
    nftName: string;
    reporterId: string;
    sellerId: string;
    reportText: string;
    status: 'pending' | 'resolved' | 'dismissed';
    createdAt: Timestamp;
}

export interface Offer {
    id: string; // doc id
    listingId: string;
    offererId: string;
    offererNickname: string;
    offererPhotoURL: string | null;
    offerAmount: number;
    expiresAt: Timestamp;
    status: 'pending' | 'accepted' | 'rejected' | 'expired';
    createdAt: Timestamp;
}

export interface Bid {
    id: string;
    userId: string;
    amount: number;
    timestamp: Timestamp;
}

export interface AuctionSession {
    id: string;
    auctionHash: string;
    status: 'active' | 'ended' | 'sold';
    
    // Common fields
    type: 'fixed' | 'auction';

    // Fixed price fields
    price?: number;
    allowOffers?: boolean;

    // Auction fields
    startPrice?: number;
    currentPrice?: number; 
    endsAt?: Timestamp;
    bidIncrementPercent?: number;
    enableAntiSnipe?: boolean; 
    buyNowPrice?: number;
    highestBidder?: {
        userId: string;
    } | null;
}

export interface Listing {
  id: string;
  instanceId: string;
  sellerId: string;
  
  status: 'active' | 'sold' | 'ended' | 'not-selling';
  createdAt: Timestamp;
  
  // Link to the current sales session (either fixed or auction)
  currentAuctionId: string | null; 
  auctionHistory: string[]; // Stores IDs of past auction sessions
}


export interface EnrichedListing extends Listing {
  nft: NftData;
  activeAuctionSession?: AuctionSession;
}
