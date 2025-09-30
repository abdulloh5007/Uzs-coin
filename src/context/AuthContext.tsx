
'use client';

import type React from 'react';
import { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithCustomToken,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, db } from '@/lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { usePathname, useRouter } from 'next/navigation';
import { Coins } from 'lucide-react';
import { SDKProvider, useInitDataRaw } from '@telegram-apps/sdk-react';
import { disableVerticalSwipes, init, isSwipeBehaviorSupported, mountSwipeBehavior, swipeBehavior } from '@telegram-apps/sdk';

interface AuthContextType {
  currentUser: User | null;
  loading: boolean;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const AuthContent: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  const initData = useInitDataRaw({ ssr: true });

  useEffect(() => {
    const setupSwipe = async () => {
      try {
        // avval init qilish
        await init();
        
        if (isSwipeBehaviorSupported()) {
          swipeBehavior.mount()
          disableVerticalSwipes();
          mountSwipeBehavior();
        }
      } catch (err) {
        console.error("Swipe init error:", err);
      }
    };
  
    setupSwipe();
  }, [initData]);

  useEffect(() => {
    const processAuth = async () => {
      if (!initData?.result?.user?.id) {
        console.log('Вне из тг');
        router.push('/welcome');
        return;
      }
  
      try {
        const res = await fetch(`/api/create-token?tg_user_id=${initData.result.user?.id}`);
        if (!res.ok) throw new Error('Failed to create custom token');
  
        const { token } = await res.json();
        const userCredential = await signInWithCustomToken(auth, token);
        const user = userCredential.user;
  
        const uid = `tg_${initData.result.user?.id}`;
        const userDocRef = doc(db, 'users', uid);
        const docSnap = await getDoc(userDocRef);
  
        if (docSnap.exists()) {
          setCurrentUser(user);
  
          // ⚡️ проверяем startParam
          const startParam = initData?.result?.startParam;
          if (startParam) {
            const match = startParam.match(/uzscoin_auction-(.+)$/);
            if (match) {
              const auctionId = match[1];
              router.replace(`/auction/${auctionId}`);
              return; // чтобы не идти дальше
            }
          }
        } else {
          router.push('/register');
        }
      } catch (error) {
        console.error("Telegram auth failed:", error);
        router.push('/register');
      } finally {
        setLoading(false);
      }
    };
  
    if (initData !== undefined) {
      processAuth();
    }
  }, [initData, router]);

  const pathname = usePathname();

  useEffect(() => {
    if (pathname === '/welcome') {
      setLoading(false);
    }
  }, [pathname]);

  const logout = async () => {
    await signOut(auth);
    setCurrentUser(null);
    router.push('/welcome');
  };

  if (loading) {
    return (
      <div className="flex flex-col min-h-screen items-center justify-center bg-background text-foreground">
        <Coins className="w-16 h-16 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ currentUser, loading, logout }}>
      {children}
    </AuthContext.Provider>
  );
};


export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <SDKProvider ssr={true}>
      <AuthContent>{children}</AuthContent>
    </SDKProvider>
  )
}

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
