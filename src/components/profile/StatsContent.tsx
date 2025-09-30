
'use client';

import React from 'react';
import type { ProfileData } from '@/hooks/use-user-profile';
import { Skeleton } from '@/components/ui/skeleton';
import { getLeagueInfo } from '@/lib/leagues';
import LeagueInfoCard from '@/components/profile/LeagueInfoCard';
import StatCard from '@/components/profile/StatCard';
import { Coins, Landmark, Trophy, MousePointerClick, BarChartHorizontal, ClockIcon, CalendarDays } from 'lucide-react';
import { format } from 'date-fns';
import { ru } from 'date-fns/locale';

interface StatsContentProps {
    stats: ProfileData | null;
    isLoading: boolean;
    onOpenLeaderboard: () => void;
}

function formatTimePlayed(totalSeconds: number): string {
    if (!totalSeconds) return '0м';
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);

    let result = '';
    if (days > 0) result += `${days}д `;
    if (hours > 0) result += `${hours}ч `;
    if (minutes > 0 || (days === 0 && hours === 0)) result += `${minutes}м`;
    
    return result.trim();
}

const StatsContent: React.FC<StatsContentProps> = ({ stats, isLoading, onOpenLeaderboard }) => {
  if (isLoading || !stats) {
    return (
      <div className="w-full space-y-4">
        <Skeleton className="h-[125px] w-full rounded-lg"/>
        <Skeleton className="h-20 w-full rounded-lg" />
        <Skeleton className="h-20 w-full rounded-lg" />
        <Skeleton className="h-20 w-full rounded-lg" />
      </div>
    );
  }

  const { currentLeague, nextLeague, progressPercentage } = getLeagueInfo(stats.stats.totalScoreCollected);

  return (
    <div className="w-full animate-in fade-in duration-300">
      <div className="text-left space-y-4">
        <div onClick={onOpenLeaderboard} className="cursor-pointer">
            <LeagueInfoCard
                currentLeague={currentLeague}
                nextLeague={nextLeague}
                leagueScore={stats.stats.totalScoreCollected} 
                progressPercentage={progressPercentage}
            />
        </div>
        <StatCard icon={Coins} label="Баланс (монеты)" value={stats.score.toLocaleString()} />
        <StatCard icon={Landmark} label="Баланс (UZS-COIN)" value={`${stats.uzs_coin_balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`} />
        <StatCard icon={Trophy} label="Общий счет" value={stats.stats.totalScoreCollected.toLocaleString()} />
        <StatCard icon={BarChartHorizontal} label="Всего кликов" value={stats.stats.totalClicks.toLocaleString()} />
        <StatCard icon={ClockIcon} label="Время в игре" value={formatTimePlayed(stats.stats.timePlayedOnSiteSeconds)} />
        <StatCard icon={CalendarDays} label="Дата регистрации" value={stats.stats.gameStartTime ? format(new Date(stats.stats.gameStartTime), 'd MMMM yyyy', { locale: ru }) : '-'} />
      </div>
    </div>
  );
};

export default StatsContent;
