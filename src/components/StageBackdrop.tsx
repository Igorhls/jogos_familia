import React, { useMemo } from 'react';
import type { ThemeMode } from '../types';

interface Props {
  theme: ThemeMode;
}

export const StageBackdrop: React.FC<Props> = ({ theme }) => {
  const snowflakes = useMemo(() => {
    return Array.from({ length: 24 }, (_, i) => ({
      id: i,
      left: `${(i * 4.3 + (i % 3) * 2.1) % 98}%`,
      delay: `${(i * 0.7) % 9}s`,
      duration: `${8 + (i % 6) * 2.1}s`,
      size: `${0.75 + (i % 4) * 0.35}rem`,
      char: i % 3 === 0 ? '❄' : i % 3 === 1 ? '✦' : '•',
    }));
  }, []);

  return (
    <div className="stage-backdrop" aria-hidden="true">
      <div className="stage-beam left" />
      <div className="stage-beam right" />
      {theme === 'natal' && (
        <div className="snow-layer">
          {snowflakes.map((f) => (
            <span
              key={f.id}
              className="snowflake"
              style={{
                left: f.left,
                animationDelay: f.delay,
                animationDuration: f.duration,
                fontSize: f.size,
              }}
            >
              {f.char}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
