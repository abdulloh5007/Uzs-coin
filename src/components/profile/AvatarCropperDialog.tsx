
'use client';

import React, { useState, useRef } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import ReactCrop, {
  centerCrop,
  makeAspectCrop,
  type Crop,
  type PixelCrop,
} from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import { RotateCcw, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';

interface AvatarCropperDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  imageSrc: string | null;
  onSave: (images: { originalBase64: string, croppedBase64: string } | null) => void;
}

function getCroppedImg(
    image: HTMLImageElement,
    pixelCrop: PixelCrop,
    rotation = 0
): Promise<string> {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    if (!ctx) {
        throw new Error('No 2d context');
    }

    const scaleX = image.naturalWidth / image.width;
    const scaleY = image.naturalHeight / image.height;
    
    const outputWidth = pixelCrop.width;
    const outputHeight = pixelCrop.height;
    
    canvas.width = outputWidth;
    canvas.height = outputHeight;

    ctx.translate(outputWidth / 2, outputHeight / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.translate(-outputWidth / 2, -outputHeight / 2);

    ctx.drawImage(
        image,
        pixelCrop.x * scaleX,
        pixelCrop.y * scaleY,
        pixelCrop.width * scaleX,
        pixelCrop.height * scaleY,
        0,
        0,
        outputWidth,
        outputHeight
    );

    return new Promise((resolve) => {
        resolve(canvas.toDataURL('image/webp', 0.9));
    });
}

const AvatarCropperDialog: React.FC<AvatarCropperDialogProps> = ({
  isOpen,
  onOpenChange,
  imageSrc,
  onSave,
}) => {
  const imgRef = useRef<HTMLImageElement>(null);
  const [crop, setCrop] = useState<Crop>();
  const [completedCrop, setCompletedCrop] = useState<PixelCrop>();
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);

  function onImageLoad(e: React.SyntheticEvent<HTMLImageElement>) {
    const { width, height } = e.currentTarget;
    const crop = centerCrop(
      makeAspectCrop(
        {
          unit: '%',
          width: 90,
        },
        1, // aspect ratio 1:1
        width,
        height
      ),
      width,
      height
    );
    setCrop(crop);
  }

  const handleSave = async () => {
    if (completedCrop?.width && completedCrop?.height && imgRef.current && imageSrc) {
        try {
            const croppedImageBase64 = await getCroppedImg(
                imgRef.current,
                completedCrop,
                rotation
            );
            onSave({ originalBase64: imageSrc, croppedBase64: croppedImageBase64 });
        } catch(e) {
            console.error(e);
            onSave(null);
        }
    } else {
        onSave(null);
    }
  };

  if (!imageSrc) return null;

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-background border-border p-0 shadow-2xl flex flex-col max-h-[90vh]">
        <DialogHeader className="p-6 pb-4 border-b border-border/50">
          <DialogTitle>Редактировать аватар</DialogTitle>
          <DialogDescription>
            Настройте ваше изображение перед загрузкой.
          </DialogDescription>
        </DialogHeader>
        
        <div className="p-6 flex-grow overflow-hidden flex flex-col gap-6">
            <div className="w-full h-64 md:h-80 flex items-center justify-center bg-muted/50 rounded-md">
                <ReactCrop
                    crop={crop}
                    onChange={(_, percentCrop) => setCrop(percentCrop)}
                    onComplete={(c) => setCompletedCrop(c)}
                    aspect={1}
                    circularCrop
                    keepSelection={true}
                >
                    <img
                        ref={imgRef}
                        alt="Crop me"
                        src={imageSrc}
                        style={{ transform: `scale(${scale}) rotate(${rotation}deg)` }}
                        onLoad={onImageLoad}
                        className="max-h-64 md:max-h-80"
                    />
                </ReactCrop>
            </div>
            
            <div className="space-y-4 pt-4">
                <div className="flex items-center gap-2">
                    <ZoomOut className="w-5 h-5 text-muted-foreground" />
                    <Slider
                        value={[scale]}
                        min={0.5}
                        max={3}
                        step={0.01}
                        onValueChange={(val) => setScale(val[0])}
                        aria-label="Zoom"
                    />
                    <ZoomIn className="w-5 h-5 text-muted-foreground" />
                </div>
                <div className="flex items-center gap-2">
                    <RotateCcw className="w-5 h-5 text-muted-foreground" />
                    <Slider
                        value={[rotation]}
                        min={-180}
                        max={180}
                        step={1}
                        onValueChange={(val) => setRotation(val[0])}
                        aria-label="Rotate"
                    />
                    <RotateCw className="w-5 h-5 text-muted-foreground" />
                </div>
            </div>

        </div>

        <DialogFooter className="p-6 border-t border-border/50 bg-background mt-auto flex-row justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Отмена</Button>
          <Button onClick={handleSave}>Сохранить</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default AvatarCropperDialog;
