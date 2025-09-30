
'use client';

import useSWR from 'swr';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { ViewSettingsCollection } from '@/types/collections';

const initialViewSubSettings = { scale: 100, translateX: 0, translateY: 0, innerShadowBlur: 200, innerShadowOpacity: 0.4 };
const initialViewSettings: ViewSettingsCollection = {
    animation: initialViewSubSettings,
    pattern: initialViewSubSettings,
    background: initialViewSubSettings,
    card: { ...initialViewSubSettings, scale: 100, translateX: 0, translateY: 0 }
};


const fetcher = async (): Promise<{ card: ViewSettingsCollection, modal: ViewSettingsCollection, collection: ViewSettingsCollection, cart: ViewSettingsCollection, auctionDetail: ViewSettingsCollection }> => {
  const globalSettingsRef = doc(db, 'settings', 'globalNftAppearance');
  const docSnap = await getDoc(globalSettingsRef);

  if (docSnap.exists()) {
    const data = docSnap.data();
    return {
      card: data.globalCardView || initialViewSettings,
      modal: data.globalModalView || initialViewSettings,
      collection: data.globalCollectionView || initialViewSettings,
      cart: data.globalCartView || initialViewSettings,
      auctionDetail: data.globalAuctionDetailView || initialViewSettings,
    };
  }
  
  return {
    card: initialViewSettings,
    modal: initialViewSettings,
    collection: initialViewSettings,
    cart: initialViewSettings,
    auctionDetail: initialViewSettings,
  };
};

export default function useGlobalNftAppearance() {
  const { data, error, isLoading } = useSWR('globalNftAppearance', fetcher, { revalidateOnFocus: false });

  return {
    settings: data,
    isLoading,
    isError: error,
  };
}
