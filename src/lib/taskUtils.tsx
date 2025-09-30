
/**
 * @fileOverview Utility functions for task management.
 *
 * - checkAndNotifyTaskCompletion - Checks for task completion and shows notifications.
 */

import type { Task } from '@/types/tasks';
import type { Toast, ToastActionElement } from "@/hooks/use-toast";
import { ToastAction } from '@/components/ui/toast';
import { CheckCircle2 } from 'lucide-react';
import React from 'react';

export function checkAndNotifyTaskCompletion(
  currentProgress: Record<string, number>,
  allTasks: Task[],
  claimedTierIds: string[],
  completedUnclaimedTaskTierIds: string[],
  toastFn: (props: Toast) => void,
  showNewTaskCompletedToast: boolean = true,
  onCompletionSave?: () => void, // Optional callback to trigger a save
  onNavigate?: (path: string) => void
): { newCompletedUnclaimedTierIds: string[], newRewardsWereAdded: boolean } {
  let newUnclaimedIds = [...completedUnclaimedTaskTierIds];
  let newRewardsWereAddedThisCheck = false;

  allTasks.forEach(task => {
    task.tiers.forEach(tier => {
      const progressKey = tier.progressKey || 'userScore'; // Default to userScore for legacy tasks
      const progressVal = currentProgress[progressKey] || 0;
      
      if (progressVal >= tier.target) {
        if (!newUnclaimedIds.includes(tier.id) && !claimedTierIds.includes(tier.id)) {
          newUnclaimedIds.push(tier.id);
          newRewardsWereAddedThisCheck = true;

          // Trigger save before showing toast
          if (onCompletionSave) {
            onCompletionSave();
          }
          
          if (showNewTaskCompletedToast) {
            toastFn({
              title: (
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-green-400" />
                  <span className="font-semibold text-foreground">Награда готова к получению!</span>
                </div>
              ),
              description: (
                <p className="text-sm text-muted-foreground">
                  <span className="font-medium text-primary">{task.title}</span>: {tier.description}
                </p>
              ),
              duration: 5000,
              action: onNavigate ? (
                <ToastAction altText="К наградам" onClick={() => onNavigate('/rewards')}>
                  К наградам
                </ToastAction>
              ) as ToastActionElement : undefined,
            });
          }
        }
      }
    });
  });

  

  return { newCompletedUnclaimedTierIds: newUnclaimedIds, newRewardsWereAdded: newRewardsWereAddedThisCheck };
}
