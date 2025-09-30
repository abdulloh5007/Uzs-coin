
'use client';

import useSWR from 'swr';
import { collection, getDocs, orderBy, query } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { NftItem, AnimatedAsset } from '@/types/collections';

const fetcher = async (): Promise<NftItem[]> => {
  const nftCollectionRef = collection(db, 'nfts');
  const q = query(nftCollectionRef, orderBy('createdAt', 'desc'));
  
  const assetsSnap = await getDocs(collection(db, 'animated_assets'));
  const assetsMap = new Map<string, string>();
  assetsSnap.forEach(doc => {
      const data = doc.data() as AnimatedAsset;
      assetsMap.set(doc.id, data.tgsUrl);
  });

  const nftQuerySnapshot = await getDocs(q);
  
  const fetchedNfts: NftItem[] = nftQuerySnapshot.docs.map(doc => {
    const data = doc.data();
    return {
      docId: doc.id,
      id: data.id,
      name: data.name,
      name_lowercase: data.name_lowercase,
      type: data.type,
      price: data.price,
      edition: data.edition,
      totalEdition: data.totalEdition,
      collectionName: data.name.split(' ')[0],
      
      animationAssetId: data.animationAssetId,
      patternAssetId: data.patternAssetId,
      backgroundAssetId: data.backgroundAssetId,

      viewSettings: data.viewSettings,
      cardViewSettings: data.cardViewSettings,
      modalViewSettings: data.modalViewSettings,
      createdAt: data.createdAt,
    } as NftItem;
  });

  return fetchedNfts;
};

export default function useShopItems() {
  const { data, error, isLoading, mutate } = useSWR('shopItems', fetcher, { revalidateOnFocus: false });

  return {
    shopItems: data,
    isLoading,
    isError: error,
    mutate
  };
}
