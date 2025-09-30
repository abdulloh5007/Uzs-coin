
'use client';

import React, { useState, useRef, useCallback, forwardRef, useImperativeHandle, useEffect } from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import Image from 'next/image';
import { initHapticFeedback } from '@telegram-apps/sdk-react';

interface ClickableCoinProps {
  disabled: boolean;
  isBoostActive?: boolean;
  onClick: (x: number, y: number) => void;
}

export interface ClickableCoinRef {
    triggerClickAnimation: (x: number, y: number) => void;
}

const ClickableCoin = forwardRef<ClickableCoinRef, ClickableCoinProps>(({
  disabled,
  isBoostActive = false,
  onClick
}, ref) => {
  const coinRef = useRef<HTMLDivElement>(null);
  const [isPressed, setIsPressed] = useState(false);
  const [transformStyle, setTransformStyle] = useState({});
  const lastTouchCoords = useRef({ x: 0, y: 0 });
  const haptic = initHapticFeedback();

  const resetCoin = useCallback(() => {
    setTransformStyle({
      transition: 'transform 0.2s cubic-bezier(.2,1.6,.3,1)',
      transform: 'perspective(800px) rotateX(0) rotateY(0) scale(1)',
    });
    setIsPressed(false);
  }, []);
  
  const applyTilt = (x: number, y: number, scale: number = 0.92) => {
      if (!coinRef.current) return;
      const coinRect = coinRef.current.getBoundingClientRect();
      const cx = coinRect.left + coinRect.width / 2;
      const cy = coinRect.top + coinRect.height / 2;
      const dx = (x - cx) / (coinRect.width / 2);
      const dy = (y - cy) / (coinRect.height / 2);
      
      setTransformStyle({
        transition: 'transform 0.2s ease-out',
        transform: `perspective(800px) rotateX(${-dy * 25}deg) rotateY(${dx * 25}deg) scale(${scale})`,
      });
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    // Capture the pointer to ensure we get subsequent events
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    
    lastTouchCoords.current = { x: e.clientX, y: e.clientY };
    applyTilt(e.clientX, e.clientY);
    setIsPressed(true);
    haptic.impactOccurred('soft')
  };
  
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || !isPressed) return;
    applyTilt(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      if (disabled || !isPressed) return;
      
      onClick(lastTouchCoords.current.x, lastTouchCoords.current.y);
      resetCoin();
      window.Telegram?.WebApp?.HapticFeedback.impactOccurred("light");
      // Release pointer capture
      if ((e.target as HTMLElement).hasPointerCapture(e.pointerId)) {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      }
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPressed) {
      resetCoin();
      if ((e.target as HTMLElement).hasPointerCapture(e.pointerId)) {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      }
    }
  };

  useImperativeHandle(ref, () => ({
      triggerClickAnimation: (x, y) => {
          applyTilt(x, y);
          setTimeout(resetCoin, 150);
      }
  }));

  return (
    <motion.div
      ref={coinRef}
      aria-label="Click coin"
      className={cn(
        "relative w-full h-full rounded-full cursor-pointer select-none touch-manipulation",
        isBoostActive && "animate-boost-pulse"
      )}
      style={transformStyle}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <Image 
        src="/coin.svg" 
        alt="UzsCoin" 
        layout="fill" 
        unoptimized 
        className="drop-shadow-2xl"
        priority
        draggable={false}
      />
    </motion.div>
  );
});

ClickableCoin.displayName = 'ClickableCoin';
export default ClickableCoin;
