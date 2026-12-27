import React, { useEffect, useState } from 'react';
import { FastForward, RotateCcw, Users } from 'lucide-react';
import type { ThemeMode } from '../types';
import { sound } from '../utils/sounds';
import { fireCelebration } from '../utils/confetti';

export interface PodiumEntry {
  id: string;
  name: string;
  avatar: string;
  score: number;
  scoreLabel: string;
  subLabel?: string;
  badges?: string[];
}

interface Props {
  theme: ThemeMode;
  title: string;
  subtitle: string;
  entries: PodiumEntry[];
  onNewMatch: () => void;
  onBackToLobby: () => void;
}

// Kahoot-style dramatic reveal stages:
// 0 = Drumroll suspense ("Quem levou o troféu hoje?!")
// 1 = 3rd place rises
// 2 = 2nd place rises + final drumroll
// 3 = 1st place CHAMPION bursts with confetti + full ranking!
export const GamePodium: React.FC<Props> = ({
  theme,
  title,
  subtitle,
  entries,
  onNewMatch,
  onBackToLobby,
}) => {
  const [stage, setStage] = useState<0 | 1 | 2 | 3>(0);

  const first = entries[0] || null;
  const second = entries[1] || null;
  const third = entries[2] || null;
  const rest = entries.slice(3);

  const topScore = first?.score ?? 0;
  const champions = topScore > 0 ? entries.filter((e) => e.score === topScore) : entries.slice(0, 1);
  const isTie = champions.length > 1;

  useEffect(() => {
    setStage(0);
    const timers: number[] = [];

    sound.drumroll();

    const hasThird = Boolean(third);
    const hasSecond = Boolean(second);

    if (hasThird) {
      timers.push(
        window.setTimeout(() => {
          setStage(1);
          sound.clueReveal(1);
        }, 1450)
      );
      timers.push(
        window.setTimeout(() => {
          setStage(2);
          sound.clueReveal(2);
          window.setTimeout(() => sound.drumroll(), 350);
        }, 2950)
      );
      timers.push(
        window.setTimeout(() => {
          setStage(3);
          sound.winner();
          fireCelebration(theme);
          window.setTimeout(() => fireCelebration(theme), 420);
          window.setTimeout(() => fireCelebration(theme), 900);
        }, 4850)
      );
    } else if (hasSecond) {
      timers.push(
        window.setTimeout(() => {
          setStage(2);
          sound.clueReveal(2);
          window.setTimeout(() => sound.drumroll(), 350);
        }, 1450)
      );
      timers.push(
        window.setTimeout(() => {
          setStage(3);
          sound.winner();
          fireCelebration(theme);
          window.setTimeout(() => fireCelebration(theme), 420);
          window.setTimeout(() => fireCelebration(theme), 900);
        }, 3350)
      );
    } else {
      timers.push(
        window.setTimeout(() => {
          setStage(3);
          sound.winner();
          fireCelebration(theme);
        }, 1500)
      );
    }

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [entries.length, theme]);

  const skipDrama = () => {
    setStage(3);
    sound.winner();
    fireCelebration(theme);
  };

  const showThird = stage >= 1 && Boolean(third);
  const showSecond = stage >= 2 && Boolean(second);
  const showFirst = stage >= 3 && Boolean(first);

  return (
    <section className="glass-panel podium-stage">
      {/* TOP BANNER: SUSPENSE -> CHAMPION REVEAL */}
      {stage < 3 ? (
        <div className="podium-suspense-banner">
          <div style={{ fontSize: '2.6rem', marginBottom: 4 }}>🥁🏆🥁</div>
          <div className="winner-crown-label" style={{ fontSize: '1.1rem' }}>
            {stage === 0
              ? 'ATENÇÃO, FAMÍLIA... CALCULANDO O PÓDIO!'
              : stage === 1
              ? '3º LUGAR REVELADO... QUEM VAI LEVAR O OURO?!'
              : 'RUFEM OS TAMBORES... O 1º LUGAR É...'}
          </div>
          <div style={{ marginTop: 10 }}>
            <button className="btn btn-ghost btn-mini" onClick={skipDrama}>
              <FastForward size={14} /> Pular suspense
            </button>
          </div>
        </div>
      ) : (
        <div className="winner-spotlight" style={{ padding: '26px 24px' }}>
          <div className="winner-crown-label">
            {isTie ? '👑 EMPATE NO TOPO DO PÓDIO! 👑' : `🏆 ${title.toUpperCase()} 🏆`}
          </div>
          <div className="winner-names">
            {champions.length > 0
              ? champions.map((c) => `${c.avatar} ${c.name}`).join('  &  ')
              : 'Fim de Jogo!'}
          </div>
          <div style={{ color: 'var(--text-muted)', fontSize: '1.15rem', fontWeight: 700, marginTop: 4 }}>
            {subtitle}
          </div>
        </div>
      )}

      {/* 3-COLUMN KAHOOT RISING PODIUM */}
      <div className="podium-columns">
        {/* 2nd Place */}
        {second && (
          <div className={`podium-col rank-2 ${showSecond ? 'podium-visible' : 'podium-hidden'}`}>
            <div className="podium-avatar">{second.avatar}</div>
            <div className="podium-name">{second.name}</div>
            <div className="podium-score">{second.scoreLabel}</div>
            {second.subLabel && <div className="podium-sub">{second.subLabel}</div>}
            <div className="podium-pedestal">
              <span>🥈</span>
              <strong>2º</strong>
            </div>
          </div>
        )}

        {/* 1st Place */}
        {first && (
          <div className={`podium-col rank-1 ${showFirst ? 'podium-visible' : 'podium-hidden'}`}>
            <div className="podium-crown">👑</div>
            <div className="podium-avatar">{first.avatar}</div>
            <div className="podium-name">{first.name}</div>
            <div className="podium-score">{first.scoreLabel}</div>
            {first.subLabel && <div className="podium-sub">{first.subLabel}</div>}
            <div className="podium-pedestal">
              <span>🥇</span>
              <strong>1º</strong>
            </div>
          </div>
        )}

        {/* 3rd Place */}
        {third && (
          <div className={`podium-col rank-3 ${showThird ? 'podium-visible' : 'podium-hidden'}`}>
            <div className="podium-avatar">{third.avatar}</div>
            <div className="podium-name">{third.name}</div>
            <div className="podium-score">{third.scoreLabel}</div>
            {third.subLabel && <div className="podium-sub">{third.subLabel}</div>}
            <div className="podium-pedestal">
              <span>🥉</span>
              <strong>3º</strong>
            </div>
          </div>
        )}
      </div>

      {/* TITLES / DETAILS & FULL RANKING (SHOWN AFTER 1ST PLACE REVEAL) */}
      {stage >= 3 && (
        <>
          {entries.some((e) => e.badges && e.badges.length > 0) && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: 12,
                animation: 'popIn 0.45s ease',
              }}
            >
              {entries
                .filter((e) => e.badges && e.badges.length > 0)
                .map((e) => (
                  <div
                    key={e.id}
                    style={{
                      padding: '14px 16px',
                      borderRadius: 18,
                      background: 'rgba(0,0,0,0.28)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: '1.08rem', marginBottom: 8, color: 'var(--accent-gold)' }}>
                      {e.avatar} {e.name} — {e.scoreLabel}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 5,
                        fontSize: '0.92rem',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {e.badges!.map((b, i) => (
                        <span key={i}>🏅 {b}</span>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          )}

          {rest.length > 0 && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'center',
                gap: 10,
                animation: 'popIn 0.45s ease',
              }}
            >
              {rest.map((entry, idx) => (
                <div key={entry.id} className="voter-reveal-chip" style={{ fontSize: '1.02rem' }}>
                  <strong>#{idx + 4}</strong>
                  <span>{entry.avatar}</span>
                  <span>{entry.name}</span>
                  <span style={{ color: 'var(--accent-gold)' }}>{entry.scoreLabel}</span>
                </div>
              ))}
            </div>
          )}

          <div className="host-controls-dock">
            <button className="btn btn-ghost btn-lg" onClick={onBackToLobby}>
              <Users size={20} /> Voltar ao Lobby
            </button>
            <button className="btn btn-gold btn-xl pulse-glow" onClick={onNewMatch}>
              <RotateCcw size={22} /> Jogar Nova Partida (Zerar Placar)
            </button>
          </div>
        </>
      )}
    </section>
  );
};
