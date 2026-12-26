'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import Scoreboard from '@/components/Scoreboard';
import BallFeed from '@/components/BallFeed';
import PredictionPanel from '@/components/PredictionPanel';
import FanChat from '@/components/FanChat';
import AskMatch from '@/components/AskMatch';
import AuthModal from '@/components/AuthModal';
import ManhattanChart from '@/components/ManhattanChart';
import ScorecardDetail from '@/components/ScorecardDetail';
import VoiceAsk from '@/components/VoiceAsk';
import PartnershipTracker from '@/components/PartnershipTracker';
import ShareScore from '@/components/ShareScore';
import { useMatchWebSocket, Ball, Scorecard, ChatMessage } from '@/hooks/useMatchWebSocket';
import { getLeaderboard, getMyPredictions, getCurrentUser, isLoggedIn, logout } from '@/lib/api';
import { useSoundEffects } from '@/hooks/useSoundEffects';

const MATCH_ID = 'demo';
const TEAM1 = 'India';
const TEAM2 = 'Australia';

type Tab = 'live' | 'scorecard' | 'predictions' | 'chat' | 'ask';

const tabs: { id: Tab; label: string; icon: string }[] = [
  { id: 'live', label: 'Live', icon: '🏏' },
  { id: 'scorecard', label: 'Scorecard', icon: '📊' },
  { id: 'predictions', label: 'Predict', icon: '🎯' },
  { id: 'chat', label: 'Chat', icon: '💬' },
  { id: 'ask', label: 'Ask AI', icon: '✨' },
];

export default function Home() {
  const [tab, setTab] = useState<Tab>('live');
  const [scorecard, setScorecard] = useState<Scorecard | null>(null);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [commentaries, setCommentaries] = useState<Map<number, string>>(new Map());
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [userPredictions, setUserPredictions] = useState<any[]>([]);
  const [showAuth, setShowAuth] = useState(false);
  const [user, setUser] = useState<any>(null);
  const [matchStatus, setMatchStatus] = useState('live');
  const [inningsSummary, setInningsSummary] = useState<string | null>(null);
  const [notification, setNotification] = useState<{ text: string; type: 'wicket' | 'six' | 'four' | 'info' } | null>(null);
  const notificationTimer = useRef<NodeJS.Timeout>(undefined);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const { playFour, playSix, playWicket, playDot } = useSoundEffects();

  const showNotification = useCallback((text: string, type: 'wicket' | 'six' | 'four' | 'info' = 'info') => {
    setNotification({ text, type });
    if (notificationTimer.current) clearTimeout(notificationTimer.current);
    notificationTimer.current = setTimeout(() => setNotification(null), 4000);
  }, []);

  useEffect(() => {
    setUser(getCurrentUser());
  }, []);

  useEffect(() => {
    const loadLeaderboard = () => {
      getLeaderboard(MATCH_ID).then(data => setLeaderboard(data.leaderboard)).catch(() => {});
    };
    loadLeaderboard();
    const interval = setInterval(loadLeaderboard, 10000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (isLoggedIn()) {
      getMyPredictions(MATCH_ID).then(data => setUserPredictions(data.predictions)).catch(() => {});
    }
  }, [user]);

  const { connected, replaying } = useMatchWebSocket(MATCH_ID, {
    onBall: useCallback((ball: Ball, replay: boolean) => {
      setBalls(prev => {
        if (prev.some(b => b.seq === ball.seq)) return prev;
        const updated = [...prev, ball].sort((a, b) => a.seq - b.seq);
        return updated.slice(-500);
      });
      if (ball.scorecard) setScorecard(ball.scorecard);
      if (!replay) {
        if (ball.is_wicket) {
          showNotification(`WICKET! ${ball.batsman} is out!`, 'wicket');
          if (soundEnabled) playWicket();
        } else if (ball.runs === 6) {
          showNotification(`SIX! ${ball.batsman} smashes it!`, 'six');
          if (soundEnabled) playSix();
        } else if (ball.runs === 4) {
          showNotification(`FOUR! ${ball.batsman} finds the boundary!`, 'four');
          if (soundEnabled) playFour();
        } else if (ball.runs === 0 && !ball.extra_type) {
          if (soundEnabled) playDot();
        }
      }
    }, [showNotification, soundEnabled, playFour, playSix, playWicket, playDot]),

    onCommentary: useCallback((seq: number, text: string) => {
      setCommentaries(prev => new Map(prev).set(seq, text));
    }, []),

    onChat: useCallback((message: ChatMessage) => {
      setChatMessages(prev => [...prev, message]);
    }, []),

    onPredictionSettled: useCallback((data: any) => {
      showNotification(`Over ${data.over + 1}: ${data.actualRuns} runs scored`, 'info');
      getLeaderboard(MATCH_ID).then(d => setLeaderboard(d.leaderboard)).catch(() => {});
      if (isLoggedIn()) getMyPredictions(MATCH_ID).then(d => setUserPredictions(d.predictions)).catch(() => {});
    }, [showNotification]),

    onInningsBreak: useCallback((data: any) => {
      showNotification(`Innings Break! Target: ${data.target}`, 'info');
    }, [showNotification]),

    onMatchComplete: useCallback((data: any) => {
      setMatchStatus('completed');
      showNotification(`${data.result}`, 'info');
    }, [showNotification]),

    onInningsSummary: useCallback((data: any) => {
      setInningsSummary(data.summary);
    }, []),

    onMatchReset: useCallback(() => {
      setBalls([]);
      setCommentaries(new Map());
      setChatMessages([]);
      setLeaderboard([]);
      setUserPredictions([]);
      setScorecard(null);
      setMatchStatus('live');
      setInningsSummary(null);
      showNotification('New match starting!', 'info');
    }, [showNotification]),

    onReplayComplete: useCallback(() => {}, []),
  });

  const handleAuth = () => {
    setShowAuth(false);
    setUser(getCurrentUser());
    if (isLoggedIn()) getMyPredictions(MATCH_ID).then(d => setUserPredictions(d.predictions)).catch(() => {});
  };

  const getNotificationStyle = () => {
    if (!notification) return '';
    switch (notification.type) {
      case 'wicket': return 'bg-red-500/90 border-red-400/50';
      case 'six': return 'bg-purple-500/90 border-purple-400/50';
      case 'four': return 'bg-emerald-500/90 border-emerald-400/50';
      default: return 'bg-cyan-600/90 border-cyan-400/50';
    }
  };

  return (
    <div className="min-h-[100dvh]" style={{ background: '#0a0e1a' }}>
      {/* Header */}
      <header className="glass sticky top-0 z-40" style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.08)' }}>
        <div className="max-w-lg mx-auto px-4 h-12 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #22d3ee 0%, #3b82f6 100%)' }}>
              <span className="text-sm">🏏</span>
            </div>
            <span className="font-bold text-[15px] text-white tracking-tight">
              Krikbuzz<span className="text-cyan-400">Live</span>
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSoundEnabled(!soundEnabled)}
              className="w-8 h-8 rounded-full flex items-center justify-center text-sm hover:bg-white/5 transition-colors"
              title={soundEnabled ? 'Mute' : 'Unmute'}
            >
              {soundEnabled ? '🔊' : '🔇'}
            </button>
            {user ? (
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-gradient-to-br from-cyan-400 to-blue-500 flex items-center justify-center text-[10px] font-bold text-white">
                  {user.name?.charAt(0)?.toUpperCase()}
                </div>
                <button
                  onClick={() => { logout(); setUser(null); setUserPredictions([]); }}
                  className="text-[11px] text-slate-500 hover:text-red-400 transition-colors"
                >
                  Exit
                </button>
              </div>
            ) : (
              <button
                onClick={() => setShowAuth(true)}
                className="px-3 py-1 rounded-full text-[11px] font-semibold text-cyan-400 border border-cyan-400/30 hover:bg-cyan-400/10 transition-all"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Notification Toast */}
      {notification && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 animate-slide-down">
          <div className={`${getNotificationStyle()} text-white px-5 py-2 rounded-full text-[13px] font-semibold shadow-2xl border backdrop-blur-md`}>
            {notification.text}
          </div>
        </div>
      )}

      {/* Main content */}
      <main className="max-w-lg mx-auto px-3 pt-3 pb-20 space-y-3">
        <Scoreboard scorecard={scorecard} team1={TEAM1} team2={TEAM2} matchStatus={matchStatus} connected={connected} />

        {/* Connection status */}
        {replaying && (
          <div className="flex items-center justify-center gap-2 py-1.5 text-[11px] text-cyan-400/60">
            <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
            Syncing missed balls...
          </div>
        )}

        <ShareScore scorecard={scorecard} team1={TEAM1} team2={TEAM2} />

        {inningsSummary && (
          <div className="rounded-xl p-3 border" style={{ background: 'rgba(234, 179, 8, 0.05)', borderColor: 'rgba(234, 179, 8, 0.15)' }}>
            <h4 className="text-[10px] font-semibold text-yellow-500/80 uppercase tracking-[0.12em] mb-1">AI Innings Summary</h4>
            <p className="text-[13px] text-yellow-200/80 leading-relaxed">{inningsSummary}</p>
          </div>
        )}

        {/* Tab content */}
        <div className="animate-fade-in">
          {tab === 'live' && (
            <div className="space-y-3">
              <ManhattanChart balls={balls} currentInnings={scorecard?.innings || 1} />
              <BallFeed balls={balls} commentaries={commentaries} />
            </div>
          )}

          {tab === 'scorecard' && (
            <div className="space-y-3">
              <ScorecardDetail balls={balls} team1={TEAM1} team2={TEAM2} />
              <PartnershipTracker balls={balls} currentInnings={scorecard?.innings || 1} />
            </div>
          )}

          {tab === 'predictions' && (
            <PredictionPanel
              matchId={MATCH_ID}
              currentInnings={scorecard?.innings || 1}
              currentOver={scorecard?.currentOver || 0}
              leaderboard={leaderboard}
              userPredictions={userPredictions}
              onPredictionMade={() => {
                getMyPredictions(MATCH_ID).then(d => setUserPredictions(d.predictions)).catch(() => {});
              }}
            />
          )}

          {tab === 'chat' && <FanChat matchId={MATCH_ID} wsMessages={chatMessages} />}

          {tab === 'ask' && (
            <div className="space-y-3">
              <VoiceAsk matchId={MATCH_ID} />
              <AskMatch matchId={MATCH_ID} />
            </div>
          )}
        </div>
      </main>

      {/* Bottom navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 safe-area-pb" style={{ background: 'rgba(10, 14, 26, 0.95)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', borderTop: '1px solid rgba(148, 163, 184, 0.06)' }}>
        <div className="max-w-lg mx-auto flex">
          {tabs.map(t => {
            const isActive = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex-1 flex flex-col items-center py-2.5 transition-all duration-200 relative ${
                  isActive ? 'text-cyan-400' : 'text-slate-600 hover:text-slate-400'
                }`}
              >
                {isActive && (
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2px] rounded-full bg-cyan-400 tab-indicator" />
                )}
                <span className="text-[17px] mb-0.5">{t.icon}</span>
                <span className="text-[9px] font-semibold uppercase tracking-[0.1em]">{t.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {showAuth && <AuthModal onAuth={handleAuth} onClose={() => setShowAuth(false)} />}
    </div>
  );
}
