import confetti from 'canvas-confetti';
import type { ThemeMode } from '../types';

export function fireCelebration(theme: ThemeMode) {
  const colors =
    theme === 'natal'
      ? ['#ef4444', '#22c55e', '#facc15', '#ffffff', '#f59e0b']
      : ['#ffd13b', '#ff2e88', '#00e5ff', '#a855f7', '#22c55e'];

  confetti({
    particleCount: 95,
    spread: 85,
    origin: { y: 0.6 },
    colors,
  });

  setTimeout(() => {
    confetti({
      particleCount: 55,
      angle: 60,
      spread: 65,
      origin: { x: 0.05, y: 0.65 },
      colors,
    });
    confetti({
      particleCount: 55,
      angle: 120,
      spread: 65,
      origin: { x: 0.95, y: 0.65 },
      colors,
    });
  }, 220);
}
