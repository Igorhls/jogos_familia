import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Database,
  Home,
  Maximize,
  Minimize,
  Sparkles,
  TreePine,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PistaChallenge, ThemeMode, TribunalQuestion } from './types';
import { sound } from './utils/sounds';
import { isSupabaseMode } from './lib/supabase';
import { fetchPerguntas, fetchPistas } from './services/dataStore';
import { StageBackdrop } from './components/StageBackdrop';
import { ThreeCluesGame } from './components/ThreeCluesGame';
import { TribunalHostGame } from './components/TribunalHostGame';
import { TribunalMobilePlayer } from './components/TribunalMobilePlayer';
import { PresenterRemoteControl } from './components/PresenterRemoteControl';
import { PistasManagerModal } from './components/PistasManagerModal';
import { PerguntasManagerModal } from './components/PerguntasManagerModal';

type HostScreen = 'home' | 'pistas' | 'tribunal';

function getSpecialRoute(): { kind: 'host' | 'player' | 'controller'; roomCode: string } {
  const path = window.location.pathname;
  if (path === '/jogar' || path.startsWith('/jogar/')) {
    const parts = path.split('/').filter(Boolean);
    return { kind: 'player', roomCode: (parts[1] || '').toUpperCase() };
  }
  if (path === '/controle' || path.startsWith('/controle/')) {
    const parts = path.split('/').filter(Boolean);
    return { kind: 'controller', roomCode: (parts[1] || '').toUpperCase() };
  }
  return { kind: 'host', roomCode: '' };
}

export const App: React.FC = () => {
  const route = getSpecialRoute();
  if (route.kind === 'player') {
    return <TribunalMobilePlayer initialRoomCode={route.roomCode} />;
  }
  if (route.kind === 'controller') {
    return <PresenterRemoteControl initialRoomCode={route.roomCode} />;
  }

  return <HostApp />;
};

const HostApp: React.FC = () => {
  const [screen, setScreen] = useState<HostScreen>('home');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem('jogo_familia_theme') === 'natal' ? 'natal' : 'auditorio';
    } catch {
      return 'auditorio';
    }
  });
  const [muted, setMuted] = useState<boolean>(() => sound.isMuted());
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [pistas, setPistas] = useState<PistaChallenge[]>([]);
  const [perguntas, setPerguntas] = useState<TribunalQuestion[]>([]);
  const [openManager, setOpenManager] = useState<'pistas' | 'perguntas' | null>(null);

  const loadPistas = useCallback(async () => {
    try {
      setPistas(await fetchPistas());
    } catch {
      // ignore
    }
  }, []);

  const loadPerguntas = useCallback(async () => {
    try {
      setPerguntas(await fetchPerguntas());
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadPistas();
    loadPerguntas();
  }, [loadPistas, loadPerguntas]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('jogo_familia_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'auditorio' ? 'natal' : 'auditorio'));
    sound.click();
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    sound.setMuted(next);
    if (!next) sound.click();
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore
    }
  };

  const navigate = (target: HostScreen) => {
    sound.click();
    setScreen(target);
  };

  return (
    <div className="stage-root" data-theme={theme}>
      <StageBackdrop theme={theme} />

      {/* TOP BAR */}
      <header className="top-bar">
        <div className="top-bar-left">
          <button className="brand-pill" onClick={() => navigate('home')}>
            <span>{theme === 'natal' ? '🎄' : '🎪'}</span>
            <span>Noite de Jogos em Família</span>
          </button>

          {screen !== 'home' && (
            <button className="btn btn-ghost" onClick={() => navigate('home')}>
              <Home size={16} /> Menu Inicial
            </button>
          )}
        </div>

        <div className="top-bar-right">
          <button
            className="btn btn-ghost"
            onClick={toggleTheme}
            title="Alternar tema visual entre Programa de Auditório e Natal"
          >
            {theme === 'auditorio' ? (
              <>
                <TreePine size={17} /> Modo Natal
              </>
            ) : (
              <>
                <Sparkles size={17} /> Modo Auditório
              </>
            )}
          </button>

          <button
            className={`btn ${muted ? 'btn-danger' : 'btn-ghost'}`}
            onClick={toggleMute}
            title={muted ? 'Ativar efeitos sonoros' : 'Silenciar efeitos sonoros'}
          >
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            {muted ? 'Mudo' : 'Som'}
          </button>

          <button
            className="btn btn-ghost icon-btn"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia (Projetor / TV)'}
          >
            {isFullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
          </button>
        </div>
      </header>

      {/* MAIN STAGE */}
      <main className="stage-main">
        {screen === 'home' && (
          <>
            <section className="home-hero">
              <div className="home-badge">
                {theme === 'natal' ? '🎅 Edição Especial de Natal 🎄' : '✨ Programa de Auditório em Casa ✨'}
              </div>
              <h1 className="home-title">
                Noite de Jogos <span>em Família</span>
              </h1>
              <p className="home-subtitle">
                Escolha o modo de jogo na TV ou projetor. A Apresentadora comanda o palco e a família participa junto!
              </p>
            </section>

            <section className="game-cards-grid">
              {/* JOGO 1 CARD */}
              <button className="game-mode-card" onClick={() => navigate('pistas')}>
                <div>
                  <span className="game-card-tag tag-pistas">🎯 Jogo 1 · Presencial ou Online</span>
                  <div className="game-card-icon">🎯</div>
                  <h2 className="game-card-title">Jogo das 3 Pistas</h2>
                  <p className="game-card-desc">
                    Clássico estilo Silvio Santos por turnos! Escolha entre <strong>Modo Presencial</strong> (falando na
                    vez de cada grupo/pessoa) ou <strong>Modo Online</strong> (QR Code no celular na sua vez)!
                  </p>
                  <div className="game-card-features">
                    <span className="feature-chip">🎤 Presencial por turnos</span>
                    <span className="feature-chip">📱 Online por turnos (QR Code)</span>
                    <span className="feature-chip">🏆 10 / 6 / 3 pontos</span>
                  </div>
                </div>
                <div className="game-card-cta">
                  Abrir Jogo das 3 Pistas <ArrowRight size={22} />
                </div>
              </button>

              {/* JOGO 2 CARD */}
              <button className="game-mode-card" onClick={() => navigate('tribunal')}>
                <div>
                  <span className="game-card-tag tag-tribunal">📱 Jogo 2 · Celulares em Tempo Real</span>
                  <div className="game-card-icon">⚖️</div>
                  <h2 className="game-card-title">Tribunal da Justiça da Família</h2>
                  <p className="game-card-desc">
                    "Quem é o mais...?" Todo mundo entra pelo QR Code no celular, vota em segredo e a TV revela o vencedor e{' '}
                    <strong>quem votou em quem</strong>!
                  </p>
                  <div className="game-card-features">
                    <span className="feature-chip">📲 QR Code + Código</span>
                    <span className="feature-chip">👀 Revela todos os votos</span>
                    <span className="feature-chip">💬 {perguntas.length} perguntas prontas</span>
                  </div>
                </div>
                <div className="game-card-cta">
                  Criar Sala do Tribunal <ArrowRight size={22} />
                </div>
              </button>
            </section>

            <section className="home-footer-strip">
              <div style={{ color: 'var(--text-muted)', fontSize: '0.98rem' }}>
                💡 <strong>Dica para a Apresentadora:</strong> aperte o botão de <strong>Tela Cheia</strong> no canto superior
                direito quando conectar na TV ou projetor!{' '}
                <span style={{ opacity: 0.75, fontSize: '0.88rem' }}>
                  ({isSupabaseMode ? '☁️ Conectado via Supabase' : '📶 Modo Wi-Fi Local'})
                </span>
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button className="btn btn-ghost" onClick={() => setOpenManager('pistas')}>
                  <Database size={16} /> Gerenciar 3 Pistas ({pistas.length})
                </button>
                <button className="btn btn-ghost" onClick={() => setOpenManager('perguntas')}>
                  <Database size={16} /> Gerenciar Perguntas ({perguntas.length})
                </button>
              </div>
            </section>
          </>
        )}

        {screen === 'pistas' && (
          <ThreeCluesGame theme={theme} pistas={pistas} onRefreshPistas={loadPistas} />
        )}

        {screen === 'tribunal' && (
          <TribunalHostGame theme={theme} perguntas={perguntas} onRefreshPerguntas={loadPerguntas} />
        )}
      </main>

      {openManager === 'pistas' && (
        <PistasManagerModal
          pistas={pistas}
          onClose={() => setOpenManager(null)}
          onRefresh={loadPistas}
        />
      )}

      {openManager === 'perguntas' && (
        <PerguntasManagerModal
          perguntas={perguntas}
          onClose={() => setOpenManager(null)}
          onRefresh={loadPerguntas}
        />
      )}
    </div>
  );
};
