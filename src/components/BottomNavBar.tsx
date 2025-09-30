'use client';

import type React from 'react';
import { useState, useEffect, useRef } from 'react';
import { User, MousePointerClick, ShoppingCart, Landmark, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { usePathname, useRouter } from 'next/navigation';
import { useHapticFeedback } from '@telegram-apps/sdk-react';

interface NavItemProps {
  icon: React.ElementType;
  label: string;
  path: string;
  isActive?: boolean;
  onClick?: () => void;
  hasNotification?: boolean;
}

const NavItem: React.FC<NavItemProps> = ({ icon: Icon, label, isActive, onClick, hasNotification }) => {
  return (
    <Button
      variant="ghost"
      onClick={onClick}
      className={cn(
        "relative flex flex-col items-center justify-center h-full p-2 flex-1 rounded-lg",
        "text-muted-foreground hover:text-foreground transition-all duration-200",
        isActive ? "text-primary" : ""
      )}
    >
      <Icon className={cn("w-6 h-6 mb-0.5", isActive ? "text-white" : "")} />
      <span className={cn("text-xs", isActive ? "font-semibold text-white" : "")}>{label}</span>
      {hasNotification && (
        <span className="absolute top-1 right-1 md:top-2 md:right-2 flex h-2.5 w-2.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500"></span>
        </span>
      )}
    </Button>
  );
};

interface BottomNavBarProps {
  onNavigate?: (path: string) => void;
  activeItem?: string;
  onVisibilityChange?: (isVisible: boolean) => void;
}

const BottomNavBar: React.FC<BottomNavBarProps> = ({ onNavigate, activeItem, onVisibilityChange }) => {
  const router = useRouter();
  const pathname = usePathname();
  const haptic = useHapticFeedback();

  const [isNavBarVisible, setIsNavBarVisible] = useState(true);
  const [buttonY, setButtonY] = useState('50%');
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ initialY: 0, initialTop: 0 });
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (onVisibilityChange) {
      onVisibilityChange(isNavBarVisible);
    }
  }, [isNavBarVisible, onVisibilityChange]);

  const navItems = [
    { icon: MousePointerClick, label: 'Uzs', path: '/' },
    { icon: ShoppingCart, label: 'Маркет', path: '/mint' },
    { icon: Landmark, label: 'Аукцион', path: '/auction' },
    { icon: User, label: 'Профиль', path: '/profile' },
  ];

  const handleItemClick = (path: string) => {
    try {
      haptic.selectionChanged();
    } catch (e) {
      // Haptic may not be available on all platforms
    }
    if (onNavigate) {
      onNavigate(path);
    } else {
      if (path.startsWith('/')) {
        router.push(path);
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      initialY: e.clientY,
      initialTop: buttonRef.current?.offsetTop || 0,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!isDragging) return;
    const deltaY = e.clientY - dragStartRef.current.initialY;
    const newTop = dragStartRef.current.initialTop + deltaY;

    const parentHeight = buttonRef.current?.parentElement?.clientHeight || window.innerHeight;
    const buttonHeight = buttonRef.current?.clientHeight || 0;

    const bottomMargin = 100;
    const constrainedTop = Math.max(
      0,
      Math.min(newTop, parentHeight - buttonHeight - bottomMargin)
    );

    setButtonY(`${constrainedTop}px`);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    setIsDragging(false);
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
  };

  const handleButtonClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const distanceMoved = Math.abs(e.clientY - dragStartRef.current.initialY);
    if (distanceMoved < 5) {
      setIsNavBarVisible(!isNavBarVisible);
    }
  };

  const currentPathForActivity = activeItem !== undefined ? activeItem : pathname;
  const isAuctionPage = pathname === '/auction';

  return (
    <>
      <div className={cn(
        "fixed bottom-2 left-1/2 -translate-x-1/2 w-[95%] max-w-md transition-transform duration-300 ease-in-out",
        !isNavBarVisible && "translate-x-[150%]",
        isAuctionPage ? "z-50" : "z-40"
      )}>
        <div className="bg-card/80 backdrop-blur-md shadow-lg rounded-2xl p-1 flex items-stretch justify-around h-16 md:h-20">
          {navItems.map((item) => {
            const currentItemIsActive = (currentPathForActivity === item.path || (currentPathForActivity === '/' && item.path === '/') || (item.path === '/' && currentPathForActivity.startsWith('/?')));
            return (
              <NavItem
                key={item.label}
                icon={item.icon}
                label={item.label}
                path={item.path}
                isActive={currentItemIsActive}
                onClick={() => handleItemClick(item.path)}
              />
            );
          })}
        </div>
      </div>
      <Button
        ref={buttonRef}
        variant="secondary"
        className={cn(
          "fixed right-0 h-16 w-6 p-0 flex items-center justify-center rounded-l-lg rounded-r-none shadow-lg cursor-grab active:cursor-grabbing select-none",
          isAuctionPage ? "z-50" : "z-40"
        )}
        style={{ top: buttonY, transform: 'translateY(-50%)' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onClick={handleButtonClick}
      >
        <ChevronRight
          className={cn(
            "h-5 w-5 text-foreground transition-transform duration-300 ease-in-out",
            !isNavBarVisible && "rotate-180"
          )}
        />
        <span className="sr-only">Toggle navigation bar</span>
      </Button>
    </>
  );
};

export default BottomNavBar;
