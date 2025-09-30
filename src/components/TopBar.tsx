
import React, { useState, useEffect } from 'react';
import { Coins, Menu, Gift, LayoutGrid, Landmark } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { Sheet, SheetContent, SheetTrigger, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useRouter, usePathname } from 'next/navigation';
import { doc, onSnapshot, collection, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { cn } from '@/lib/utils';

const TopBar: React.FC = () => {
  const { currentUser } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [score, setScore] = useState<number | null>(null);
  const [uzsCoinBalance, setUzsCoinBalance] = useState<number | null>(null);
  const [hasNewMail, setHasNewMail] = useState(false);
  const [hasNewRewards, setHasNewRewards] = useState(false);


  useEffect(() => {
    if (currentUser) {
      const userDocRef = doc(db, 'users', currentUser.uid);
      
      const unsubscribeUser = onSnapshot(userDocRef, (doc) => {
        if (doc.exists()) {
          const data = doc.data();
          setScore(data.score);
          setUzsCoinBalance(data.uzs_coin_balance || 0);
          setHasNewRewards((data.completedUnclaimedTaskTierIds || []).length > 0);
        }
      }, (error) => {
        console.error("Error fetching user data:", error);
      });
      
      const transfersRef = collection(db, 'nft_transfers');
      const qMailbox = query(transfersRef, where('recipientId', '==', currentUser.uid), where('status', '==', 'pending'));
      const unsubscribeMail = onSnapshot(qMailbox, (snapshot) => {
          setHasNewMail(!snapshot.empty);
      });

      return () => {
        unsubscribeUser();
        unsubscribeMail();
      };
    }
  }, [currentUser]);

  const handleDrawerNavigate = (path: string) => {
    router.push(path);
    setIsDrawerOpen(false);
  };

  const renderNotificationBadge = () => (
    <span className="absolute top-3 right-3 flex h-3 w-3">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
        <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
    </span>
  );
  
  const showScoreBalance = pathname !== '/';
  const showUzsCoinBalance = true; // Always show UZS-COIN balance


  return (
    <div className="fixed top-0 left-0 right-0 z-20 bg-card shadow-md">
      <div className="container mx-auto flex items-center justify-between h-16 px-4">
        <div className="flex items-center gap-2">
          <Coins className="w-8 h-8 text-primary" />
          <h1 className="text-xl md:text-2xl font-bold text-foreground">UZSCOIN</h1>
        </div>

        <div className="flex items-center gap-2">
          {currentUser && (
            <>
              <div className="hidden md:flex items-center gap-2">
                 {showScoreBalance && score !== null && (
                    <div className="flex items-center gap-2 bg-primary/10 px-3 py-1.5 rounded-full">
                      <span className="font-bold text-primary text-sm">{score.toLocaleString()}</span>
                      <Coins className="w-5 h-5 text-primary" />
                    </div>
                  )}
                  {showUzsCoinBalance && uzsCoinBalance !== null && (
                    <div className="flex items-center gap-2 bg-purple-500/10 px-3 py-1.5 rounded-full">
                      <span className="font-bold text-purple-400 text-sm">{uzsCoinBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      <Landmark className="w-5 h-5 text-purple-400" />
                    </div>
                  )}
              </div>
              <div className="hidden md:flex items-center gap-1">
                 <Button variant="ghost" size="icon" onClick={() => router.push('/rewards')} className="relative">
                    <Gift className="h-5 w-5" />
                    {hasNewRewards && <span className="absolute top-1.5 right-1.5 flex h-2.5 w-2.5"><span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span><span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500"></span></span>}
                    <span className="sr-only">Награды</span>
                  </Button>
                   <Button variant="ghost" size="icon" onClick={() => router.push('/collections')} className="relative">
                    <LayoutGrid className="h-5 w-5" />
                    {hasNewMail && <span className="absolute top-1.5 right-1.5 flex h-2.5 w-2.5"><span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span><span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500"></span></span>}
                    <span className="sr-only">Коллекция</span>
                  </Button>
              </div>

              <div className="md:hidden">
                <Sheet open={isDrawerOpen} onOpenChange={setIsDrawerOpen}>
                  <SheetTrigger asChild>
                    <Button variant="ghost" size="icon">
                      <Menu className="h-6 w-6" />
                      {(hasNewRewards || hasNewMail) && (
                         <span className="absolute top-1 right-1 flex h-2.5 w-2.5">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500"></span>
                        </span>
                      )}
                      <span className="sr-only">Открыть меню</span>
                    </Button>
                  </SheetTrigger>
                  <SheetContent side="right" className="w-[280px] p-0 flex flex-col bg-background">
                    <SheetHeader className="p-6 pb-4 border-b border-border/50 text-left">
                      <SheetTitle>Меню</SheetTitle>
                    </SheetHeader>
                    
                    <div className="px-4 py-3 border-b border-border/50 space-y-2">
                        {showScoreBalance && score !== null && (
                          <div className="flex items-center justify-center gap-2 bg-primary/10 px-3 py-1.5 rounded-full">
                            <span className="font-bold text-primary text-sm">Баланс: {score.toLocaleString()}</span>
                             <Coins className="w-5 h-5 text-primary" />
                          </div>
                        )}
                        {showUzsCoinBalance && uzsCoinBalance !== null && (
                            <div className="flex items-center justify-center gap-2 bg-purple-500/10 px-3 py-1.5 rounded-full">
                              <span className="font-bold text-purple-400 text-sm">UZS-COIN: {uzsCoinBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                              <Landmark className="w-5 h-5 text-purple-400" />
                            </div>
                        )}
                    </div>
                    
                    <nav className="flex-grow p-4 space-y-2">
                      <Button
                        variant="ghost"
                        className={cn(
                          "relative w-full justify-start text-base py-6 gap-3",
                          pathname === '/rewards' && "bg-accent text-accent-foreground"
                        )}
                        onClick={() => handleDrawerNavigate('/rewards')}
                      >
                        <Gift className="w-5 h-5 text-primary" /> Награды
                        {hasNewRewards && renderNotificationBadge()}
                      </Button>
                       <Button
                        variant="ghost"
                        className={cn(
                          "relative w-full justify-start text-base py-6 gap-3",
                          pathname === '/collections' && "bg-accent text-accent-foreground"
                        )}
                        onClick={() => handleDrawerNavigate('/collections')}
                      >
                        <LayoutGrid className="w-5 h-5 text-primary" /> Коллекция
                        {hasNewMail && renderNotificationBadge()}
                      </Button>
                    </nav>
                  </SheetContent>
                </Sheet>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default TopBar;
