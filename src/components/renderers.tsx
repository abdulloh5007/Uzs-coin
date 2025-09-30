
'use client';

import React, { useState, useEffect, useRef } from 'react';
import pako from 'pako';
import Lottie, { type LottieRefCurrentProps } from 'lottie-react';
import { cn } from '@/lib/utils';
import type { NftItem, NftViewSettings, Pattern, PatternInstance, ViewSettingsCollection, AnimatedAsset, Background } from '@/types/collections';
import useSWR from 'swr';
import { db } from '@/lib/firebase';
import { collection, getDocs, doc, getDoc } from 'firebase/firestore';

export const svgToDataUrl = (svg: string): string => {
    try {
        if (svg && svg.trim().startsWith('<svg')) {
            return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
        }
        return "";
    } catch (e) {
        console.error("Error converting SVG to data URL", e);
        return "";
    }
}

export const TgsPlayer: React.FC<{
    nft: { animationAssetId?: string };
    viewSettings: ViewSettingsCollection;
    className?: string;
    style?: React.CSSProperties;
    lottieRef?: React.RefObject<LottieRefCurrentProps>;
    onClick?: () => void;
    loop?: boolean;
}> = ({ nft, viewSettings, className, style, lottieRef, onClick, loop = false }) => {
    const { data: animation, isLoading } = useSWR(nft.animationAssetId ? `anim_${nft.animationAssetId}` : null, async () => {
        const animSnap = await getDoc(doc(db, 'animated_assets', nft.animationAssetId!));
        return animSnap.exists() ? { id: animSnap.id, ...animSnap.data() } as AnimatedAsset : null;
    });

    const [animationData, setAnimationData] = useState<object | null>(null);

    useEffect(() => {
        if (animation?.tgsUrl && (animation.tgsUrl.startsWith('data:application/gzip;base64,') || animation.tgsUrl.startsWith('data:application/octet-stream;base64,'))) {
            try {
                const base64Data = animation.tgsUrl.split(',')[1];
                const compressedData = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
                const decompressedData = pako.inflate(compressedData, { to: 'string' });
                setAnimationData(JSON.parse(decompressedData));
            } catch (error) {
                setAnimationData(null);
            }
        }
    }, [animation]);

    if (isLoading || !animationData) {
        return <div className="w-full h-full bg-muted/20 animate-pulse rounded-lg" />;
    }

    return (
        <div 
            className="absolute top-1/2 left-1/2 flex items-center justify-center"
            style={{
                width: `${viewSettings.animation.scale}%`,
                height: `${viewSettings.animation.scale}%`,
                transform: `translate(-50%, -50%) translateX(${viewSettings.animation.translateX}px) translateY(${viewSettings.animation.translateY}px)`,
                zIndex: 30,
                ...style
            }}
            onClick={onClick}
        >
            <Lottie
                lottieRef={lottieRef}
                animationData={animationData}
                loop={loop}
                autoplay={loop}
                className={cn("w-full h-full object-contain", className)}
            />
        </div>
    );
};

export const PatternRenderer: React.FC<{ pattern?: Pattern | null; settings: NftViewSettings; background?: Background | null; }> = ({ pattern, settings, background }) => {
    const [modifiedSvgString, setModifiedSvgString] = useState<string | null>(null);
    
    useEffect(() => {
        if (typeof window === 'undefined' || !pattern?.svgCode) {
            setModifiedSvgString(null);
            return;
        }

        const colorToApply = background?.patternColor;

        if (colorToApply) {
            try {
                const parser = new DOMParser();
                const doc = parser.parseFromString(pattern.svgCode, "image/svg+xml");
                const paths = doc.querySelectorAll('path');
                paths.forEach(p => {
                    p.setAttribute('fill', colorToApply);
                });
                setModifiedSvgString(new XMLSerializer().serializeToString(doc));
            } catch (e) {
                console.error("Error modifying SVG for pattern:", e);
                setModifiedSvgString(pattern.svgCode);
            }
        } else {
            setModifiedSvgString(pattern.svgCode);
        }
    }, [pattern?.svgCode, background?.patternColor]);
    
    if (!modifiedSvgString || !pattern?.instances) return null;

    const instanceElementsString = pattern.instances.map((instance: PatternInstance) => {
        const width = instance.scale * 7.68;
        const height = instance.scale * 7.68;
        return `<image href="${svgToDataUrl(modifiedSvgString)}" x="${instance.positionX - width / 2}" y="${instance.positionY - height / 2}" width="${width}" height="${height}" opacity="${instance.opacity}" transform="rotate(${instance.rotation}, ${instance.positionX}, ${instance.positionY})" />`;
    }).join('');

    const combinedSvg = `<svg viewBox="0 0 768 768" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${instanceElementsString}</svg>`;
    const finalDataUrl = svgToDataUrl(combinedSvg);

    return (
        <div
            className="absolute top-1/2 left-1/2 w-full h-full bg-contain bg-no-repeat bg-center"
            style={{
                backgroundImage: `url("${finalDataUrl}")`,
                transform: `translate(-50%, -50%) translateX(${settings.translateX}px) translateY(${settings.translateY}px) scale(${settings.scale / 100})`,
                zIndex: 10,
            }}
        />
    );
};


export const BackgroundRenderer: React.FC<{
    nft: NftItem | { backgroundAssetId?: string };
    viewSettings: ViewSettingsCollection;
}> = ({ nft, viewSettings }) => {
     const { data: background, isLoading } = useSWR(nft.backgroundAssetId ? `bg_${nft.backgroundAssetId}` : null, async () => {
        const bgSnap = await getDoc(doc(db, 'backgrounds', nft.backgroundAssetId!));
        return bgSnap.exists() ? { id: bgSnap.id, ...bgSnap.data() } as Background : null;
    });

    if (isLoading || !background) return null;

    return (
        <div className="absolute inset-0 w-full h-full bg-cover bg-center"
            style={{
                backgroundImage: `url("${svgToDataUrl(background.svgCode)}")`,
                backgroundSize: `${viewSettings.background.scale}%`,
                backgroundPosition: `${viewSettings.background.translateX}% ${viewSettings.background.translateY}%`,
            }}
        />
    );
};
