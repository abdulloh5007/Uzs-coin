
import type { Task } from '@/types/tasks';
import { Coins, MousePointerClick, Clock, ShieldCheck, Trophy, Star, Gem, Palette, Wand2 } from 'lucide-react';

export const initialDailyTasks: Task[] = [];

export const initialMainTasks: Task[] = [
  {
    id: 'main-emerald-collector',
    title: 'Изумрудный коллекционер',
    icon: Palette,
    iconColorClass: 'text-green-400',
    iconBgClass: 'bg-green-500/20',
    subtitle: 'Основное задание • Коллекционируйте скины',
    stars: 1,
    type: 'main',
    tiers: [
      { id: 'm-emerald-1', description: 'Купить изумрудный скин', target: 1, reward: 1000, progressKey: 'ownedSkin_emerald' },
    ],
  },
  {
    id: 'main-skin-collector',
    title: 'Коллекционер скинов',
    icon: Trophy,
    iconColorClass: 'text-yellow-400',
    iconBgClass: 'bg-yellow-500/20',
    subtitle: 'Основное задание • Соберите их все',
    stars: 3,
    type: 'main',
    tiers: [
      { id: 'm-skins-1', description: 'Иметь 3 скина', target: 3, reward: 10000, progressKey: 'ownedSkins_length' },
      { id: 'm-skins-2', description: 'Иметь 5 скинов', target: 5, reward: 20000, progressKey: 'ownedSkins_length' },
      { id: 'm-skins-3', description: 'Иметь 6 скинов', target: 6, reward: 50000, progressKey: 'ownedSkins_length' },
    ],
  },
  {
    id: 'main-rainbow-skin-purchase',
    title: 'Покупка радужного скина',
    icon: Wand2, 
    iconColorClass: 'text-indigo-400',
    iconBgClass: 'bg-indigo-500/20',
    subtitle: 'Основное задание • Самый яркий скин',
    stars: 1,
    type: 'main',
    tiers: [
      { id: 'm-rainbow-1', description: 'Купить радужный скин', target: 1, reward: 30000, progressKey: 'ownedSkin_rainbow' },
    ],
  },
];

export const initialLeagueTasks: Task[] = [
  {
    id: 'league-silver-milestone',
    title: 'Серебряная лига',
    icon: Star,
    iconColorClass: 'text-slate-400',
    iconBgClass: 'bg-slate-500/20',
    subtitle: 'Цель: Собрать 100,000 монет',
    stars: 1,
    type: 'league',
    tiers: [
      { id: 'l-silver-m1', description: 'Собрать 100,000 монет', target: 100000, reward: 10000, progressKey: 'totalScoreCollected' },
    ],
  },
  {
    id: 'league-gold-milestone',
    title: 'Золотая лига',
    icon: Trophy, 
    iconColorClass: 'text-yellow-400',
    iconBgClass: 'bg-yellow-500/20',
    subtitle: 'Цель: Собрать 250,000 монет',
    stars: 1,
    type: 'league',
    tiers: [
      { id: 'l-gold-m1', description: 'Собрать 250,000 монет', target: 250000, reward: 25000, progressKey: 'totalScoreCollected' },
    ],
  },
  {
    id: 'league-platinum-milestone',
    title: 'Платиновая лига',
    icon: Gem, 
    iconColorClass: 'text-cyan-400',
    iconBgClass: 'bg-cyan-500/20',
    subtitle: 'Цель: Собрать 500,000 монет',
    stars: 1,
    type: 'league',
    tiers: [
      { id: 'l-platinum-m1', description: 'Собрать 500,000 монет', target: 500000, reward: 50000, progressKey: 'totalScoreCollected' },
    ],
  },
  {
    id: 'league-diamond-milestone',
    title: 'Алмазная лига',
    icon: Gem, 
    iconColorClass: 'text-blue-400', 
    iconBgClass: 'bg-blue-500/20',
    subtitle: 'Цель: Собрать 1,000,000 монет',
    stars: 1,
    type: 'league',
    tiers: [
      { id: 'l-diamond-m1', description: 'Собрать 1,000,000 монет', target: 1000000, reward: 100000, progressKey: 'totalScoreCollected' },
    ],
  },
];
