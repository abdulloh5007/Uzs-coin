
import type { Timestamp } from 'firebase/firestore';

export interface NftViewSettings {
  scale: number;
  translateX: number;
  translateY: number;
  innerShadowBlur: number;
  innerShadowOpacity: number;
}

export interface AnimatedAsset {
  id: string;
  collectionName: string;
  modelName: string;
  modelName_lowercase: string;
  rarityPercent?: number;
  tgsUrl: string;
  createdAt: Timestamp;
}

export interface Background {
  id:string;
  name: string;
  name_lowercase: string;
  svgCode: string;
  rarityPercent?: number;
  patternColor?: string;
  textColor?: string;
  createdAt: Timestamp;
}

export interface PatternInstance {
  id: number;
  scale: number;
  positionX: number;
  positionY: number;
  opacity: number;
  rotation: number;
}

export interface Pattern {
  id: string;
  name: string;
  name_lowercase: string;
  rarityPercent?: number;
  svgCode: string;
  iconSvgCode?: string;
  instances: PatternInstance[];
  createdAt: Timestamp;
}

export interface ViewSettingsCollection {
    animation: NftViewSettings;
    pattern: NftViewSettings;
    background: NftViewSettings;
    card: NftViewSettings;
}

export interface NftItem {
  docId: string;
  id: string;
  name: string;
  name_lowercase: string;
  type: 'Spectra';
  price: number;
  edition: number;
  totalEdition: number;
  
  animationAssetId: string;
  patternAssetId: string | null;
  backgroundAssetId: string | null;

  level: number;
  
  createdAt: Timestamp;
}


// --- Below types are used for user-specific data, dialogs, etc. ---

export interface OwnedNft {
  instanceId: string; // The doc ID in the subcollection
  type: 'unique' | 'nonunique';
  pinned: boolean;
  level: number;
  pinnedAt?: Timestamp;
  
  // These fields are ONLY for 'nonunique' type and will be removed upon upgrade.
  nftId?: string;
  purchasedAt?: Timestamp;
  copyNumber?: number;
}


export interface UniqueNft {
    id: string; // Corresponds to instanceId
    ownerId: string;
    originalNftId: string; // The base NftItem id
    copyNumber: number;
    purchasedAt: Timestamp;
    name: string;
    name_lowercase: string; // The unique generated combo name
    level: number; // Will be 0 initially, 1 after upgrade
    animationAssetId: string;
    patternAssetId: string | null;
    backgroundAssetId: string | null;
    upgradedAt?: Timestamp;
}

export interface SelectedNft extends NftItem {
  instanceId: string;
  purchasedAt?: Timestamp;
  copyNumber?: number;
  pinned?: boolean;
  isEquipped?: boolean;
  source?: 'collection' | 'equipped' | 'found';
  level?: number;
  ownedData?: OwnedNft;
  uniqueData?: UniqueNft;
  
  // Populated for display, can come from base NFT or UniqueNFT
  animation?: AnimatedAsset;
  pattern?: Pattern;
  background?: Background;
}

export interface NftTransfer {
    id: string;
    instanceId: string;
    transactionHash: string;
    type: 'listed-fixed' | 'listed-auction' | 'sold' | 'won-auction' | 'returned' | 'transferred' | 'upgraded' | 'ignited';
    price: number | null;
    fee: number | null;
    currency: 'UZS_COIN';
    senderId: string; // Can be a user ID or a system ID like 'UZSCOIN_MINT' or 'UZSCOIN_AUCTION'
    recipientId: string | null;
    sentAt: Timestamp;
    comment?: string | null;
}


export interface FoundUser {
  uid: string;
  username: string;
  nickname: string;
  photoURL?: string | null;
  avatarURL?: string | null;
  isVerified?: boolean;
}
