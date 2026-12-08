import { useCallback, useEffect, useState } from 'react';
import {
  AiDifficulty,
  HockeyCustomization,
  HockeySaveData,
  HockeySettings,
} from '../types/hockey';

const STORAGE_KEY = 'air_hockey_3d_neon_v1';

function createInitialSave(): HockeySaveData {
  const isMobile =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(pointer: coarse)').matches ||
      Math.min(window.innerWidth, window.innerHeight) < 768);

  return {
    settings: {
      graphicsQuality: isMobile ? 'medium' : 'high',
      cameraAngle: 'broadcast',
      soundEnabled: true,
      musicEnabled: true,
      sfxVolume: 0.78,
      musicVolume: 0.35,
      targetScore: 7,
      matchTimerSeconds: 0,
    },
    customization: {
      tableTheme: 'classic_neon',
      puckColor: '#00f0ff',
      malletStyle: 'classic_pro',
      glowIntensity: 'vivid',
      arenaBackdrop: 'deep_grid',
    },
    stats: {
      matchesPlayed: 0,
      wins: 0,
      goalsScored: 0,
      hardWins: 0,
      cleanSheets: 0,
      unlockedItems: [],
    },
  };
}

function loadSave(): HockeySaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<HockeySaveData>;
      const base = createInitialSave();
      if (parsed && parsed.settings && parsed.customization && parsed.stats) {
        return {
          settings: { ...base.settings, ...parsed.settings },
          customization: { ...base.customization, ...parsed.customization },
          stats: { ...base.stats, ...parsed.stats },
        };
      }
    }
  } catch {
    // ignore corrupt save
  }
  return createInitialSave();
}

export function useHockeyStore() {
  const [save, setSave] = useState<HockeySaveData>(() => loadSave());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
    } catch {
      // ignore quota errors
    }
  }, [save]);

  const updateSettings = useCallback((patch: Partial<HockeySettings>) => {
    setSave((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  }, []);

  const updateCustomization = useCallback((patch: Partial<HockeyCustomization>) => {
    setSave((prev) => ({
      ...prev,
      customization: { ...prev.customization, ...patch },
    }));
  }, []);

  const recordMatchResult = useCallback(
    (opts: { p1Score: number; p2Score: number; won: boolean; difficulty?: AiDifficulty }) => {
      setSave((prev) => {
        const nextPlayed = prev.stats.matchesPlayed + 1;
        const nextWins = prev.stats.wins + (opts.won ? 1 : 0);
        const nextGoals = prev.stats.goalsScored + opts.p1Score;
        const nextHardWins = prev.stats.hardWins + (opts.won && opts.difficulty === 'hard' ? 1 : 0);
        const nextCleanSheets =
          prev.stats.cleanSheets + (opts.won && opts.p2Score === 0 ? 1 : 0);

        const unlocked = new Set(prev.stats.unlockedItems);
        if (nextWins >= 1) unlocked.add('wins_1');
        if (nextWins >= 3) unlocked.add('wins_3');
        if (nextGoals >= 5) unlocked.add('goals_5');
        if (nextHardWins >= 1) unlocked.add('hard_win');
        if (nextCleanSheets >= 1) unlocked.add('clean_sheet');

        return {
          ...prev,
          stats: {
            matchesPlayed: nextPlayed,
            wins: nextWins,
            goalsScored: nextGoals,
            hardWins: nextHardWins,
            cleanSheets: nextCleanSheets,
            unlockedItems: Array.from(unlocked),
          },
        };
      });
    },
    []
  );

  return {
    save,
    updateSettings,
    updateCustomization,
    recordMatchResult,
  };
}
