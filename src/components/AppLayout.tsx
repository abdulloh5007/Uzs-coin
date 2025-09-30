import React, { useState } from 'react';
import BottomNavBar from '@/components/BottomNavBar';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/utils';
import { Skeleton } from './ui/skeleton';

interface AppLayoutProps {
  children: React.ReactNode;
  activeItem?: string;
  className?: string;
  contentClassName?: string;
  saveGame?: () => Promise<void>;
  hideBottomNav?: boolean;
}

const AppLayout: React.FC<AppLayoutProps> = ({ children, activeItem, className, contentClassName, saveGame, hideBottomNav = false }) => {
  const router = useRouter();
  const [isNavBarVisible, setIsNavBarVisible] = useState(true);

  const handleNavigation = async (path: string) => {
    if (saveGame) {
        await saveGame();
    }
    router.push(path);
  };

  return (
    <div className={cn("flex flex-col min-h-screen bg-background text-foreground font-body antialiased", className)}>
      <main className={cn(
        "flex-grow container mx-auto px-4",
        "pt-6 md:pt-8", // Adjusted padding after removing TopBar
        "transition-all duration-300 ease-in-out",
        isNavBarVisible && !hideBottomNav ? "pb-20 md:pb-24" : "pb-4",
        contentClassName
      )}>
        {children}
      </main>
      {!hideBottomNav && (
        <BottomNavBar 
          onNavigate={handleNavigation} 
          activeItem={activeItem} 
          onVisibilityChange={setIsNavBarVisible}
        />
      )}
    </div>
  );
};

export default AppLayout;
