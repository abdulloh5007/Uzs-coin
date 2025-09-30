
'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, CheckCircle, XCircle } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { db } from '@/lib/firebase';
import { collection, query, where, getDocs, doc, setDoc } from 'firebase/firestore';
import { cn } from '@/lib/utils';

interface UsernameDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  currentUsername: string;
  userId: string;
  onSave: (newUsername: string) => void;
}

type ValidationStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid_chars' | 'too_short' | 'invalid_format';

const UsernameDialog: React.FC<UsernameDialogProps> = ({ isOpen, onOpenChange, currentUsername, userId, onSave }) => {
  const [username, setUsername] = useState(currentUsername.replace(/^@/, ''));
  const [validationStatus, setValidationStatus] = useState<ValidationStatus>('idle');
  const { toast } = useToast();
  const [isSaving, setIsSaving] = useState(false);

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setUsername(currentUsername.replace(/^@/, ''));
      setValidationStatus('idle');
    }
  }, [isOpen, currentUsername]);

  const checkUsernameAvailability = useCallback(async (name: string) => {
    if (name.toLowerCase() === currentUsername.replace(/^@/, '').toLowerCase()) {
      setValidationStatus('idle');
      return;
    }
    if (name.length < 4) {
      setValidationStatus('too_short');
      return;
    }
    if (!/^[a-zA-Z0-9_]+$/.test(name)) {
      setValidationStatus('invalid_chars');
      return;
    }
    if (name.startsWith('_') || name.endsWith('_')) {
      setValidationStatus('invalid_format');
      return;
    }

    setValidationStatus('checking');
    try {
      const usersRef = collection(db, 'users');
      const q = query(usersRef, where('username_lowercase', '==', `@${name.toLowerCase()}`));
      const querySnapshot = await getDocs(q);
      if (querySnapshot.empty) {
        setValidationStatus('available');
      } else {
        setValidationStatus('taken');
      }
    } catch (error) {
      console.error("Error checking username:", error);
      setValidationStatus('idle'); // Fallback to idle on error
    }
  }, [currentUsername]);

  // Debounce effect
  useEffect(() => {
    const handler = setTimeout(() => {
      if (username.trim() !== '' && username !== currentUsername.replace(/^@/, '')) {
        checkUsernameAvailability(username);
      } else {
        setValidationStatus('idle');
      }
    }, 500); // 500ms delay

    return () => {
      clearTimeout(handler);
    };
  }, [username, currentUsername, checkUsernameAvailability]);
  
  const handleSave = async () => {
    if (validationStatus !== 'available') return;
    setIsSaving(true);
    try {
        const userDocRef = doc(db, 'users', userId);
        const newUsernameWithAt = `@${username}`;
        await setDoc(userDocRef, {
            username: newUsernameWithAt,
            username_lowercase: newUsernameWithAt.toLowerCase()
        }, { merge: true });
        
        toast({ title: 'Успешно', description: 'Имя пользователя обновлено.'});
        onSave(newUsernameWithAt);
    } catch(error) {
        toast({ variant: 'destructive', title: 'Ошибка', description: 'Не удалось сохранить имя пользователя.'});
    } finally {
        setIsSaving(false);
    }
  };
  
  const renderValidationMessage = () => {
    switch(validationStatus) {
        case 'checking':
            return <p className="text-xs text-muted-foreground flex items-center gap-1.5"><Loader2 className="w-3 h-3 animate-spin"/> Проверка...</p>;
        case 'available':
            return <p className="text-xs text-green-500 flex items-center gap-1.5"><CheckCircle className="w-3 h-3"/> Имя пользователя @{username} свободно.</p>;
        case 'taken':
            return <p className="text-xs text-destructive flex items-center gap-1.5"><XCircle className="w-3 h-3"/> Это имя пользователя уже занято.</p>;
        case 'too_short':
            return <p className="text-xs text-destructive flex items-center gap-1.5"><XCircle className="w-3 h-3"/> Минимальная длина - 4 символа.</p>;
        case 'invalid_chars':
             return <p className="text-xs text-destructive flex items-center gap-1.5"><XCircle className="w-3 h-3"/> Разрешены только a-z, 0-9 и _.</p>;
        case 'invalid_format':
             return <p className="text-xs text-destructive flex items-center gap-1.5"><XCircle className="w-3 h-3"/> Имя не может начинаться или заканчиваться с _.</p>;
        default:
            return null;
    }
  };

  const isSaveDisabled = validationStatus !== 'available' || isSaving;

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Имя пользователя</DialogTitle>
          <DialogDescription>
            Выберите публичное имя пользователя.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
            <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">@</span>
                <Input 
                    value={username}
                    onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
                    placeholder="username"
                    className="pl-7"
                />
            </div>
            <div className="h-4">
                {renderValidationMessage()}
            </div>
            <div className="text-xs text-muted-foreground space-y-2">
                 <p>Вы можете использовать a-z, 0-9 и _. Минимальная длина — 4 символа.</p>
                 <p>По этой ссылке откроется диалог с Вами: <a href={`https://t.me/${username}`} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">t.me/{username}</a></p>
            </div>
        </div>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline">Отмена</Button></DialogClose>
          <Button onClick={handleSave} disabled={isSaveDisabled}>
            {isSaving && <Loader2 className="animate-spin mr-2" />}
            Сохранить
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default UsernameDialog;
