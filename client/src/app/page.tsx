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
  const [notification, setNotification] = useState<string | null>(null);
  const notificationTimer = useRef<NodeJS.Timeout>(undefined);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const { playFour, playSix, playWicket, playDot } = useSoundEffects();

  const showNotification = useCallback((text: string) => {
    setNotification(text);
    if (notificationTimer.current) clearTimeout(notificationTimer.current);
    notificationTimer.current = setTimeout(() => setNotification(null), 5000);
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
          showNotification(`WICKET! ${ball.batsman} is out ${ball.wicket_type}!`);
          if (soundEnabled) playWicket();
        } else if (ball.runs === 6) {
          showNotification(`SIX! ${ball.batsman} smashes it!`);
          if (soundEnabled) playSix();
        } else if (ball.runs === 4) {
          showNotification(`FOUR! ${ball.batsman} finds the boundary!`);
          if (soundEnabled) playFour();
        } else if (ball.runs === 0 && !ball.extra_type) {
          if (soundEnabled) playDot();
        }
      }
    }, [showNotification]),

    onCommentary: useCallback((seq: number, text: string) => {
      setCommentaries(prev => new Map(prev).set(seq, text));
    }, []),

    onChat: useCallback((message: ChatMessage) => {
      setChatMessages(prev => [...prev, message]);
    }, []),

    onPredictionSettled: useCallback((data: any) => {
      showNotification(`Over ${data.over + 1}: ${data.actualRuns} runs (${data.correctBucket})`);
      getLeaderboard(MATCH_ID).then(d => setLeaderboard(d.leaderboard)).catch(() => {});
      if (isLoggedIn()) getMyPredictions(MATCH_ID).then(d => setUserPredictions(d.predictions)).catch(() => {});
    }, [showNotification]),

    onInningsBreak: useCallback((data: any) => {
      showNotification(`Innings break! ${data.score} in ${data.overs} overs. Target: ${data.target}`);
    }, [showNotification]),

    onMatchComplete: useCallback((data: any) => {
      setMatchStatus('completed');
      showNotification(`Match Complete! ${data.result}`);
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
      showNotification('New match starting!');
    }, [showNotification]),

    onReplayComplete: useCallback(() => {}, []),
  });

  const handleAuth = () => {
    setShowAuth(false);
    setUser(getCurrentUser());
    if (isLoggedIn()) getMyPredictions(MATCH_ID).then(d => setUserPredictions(d.predictions)).catch(() => {});
  };

  const tabs: { id: Tab; label: string; icon: string }[] = [
    { id: 'live', label: 'Live', icon: '🏏' },
    { id: 'scorecard', label: 'Card', icon: '📊' },
    { id: 'predictions', label: 'Predict', icon: '🎯' },
    { id: 'chat', label: 'Chat', icon: '💬' },
    { id: 'ask', label: 'Ask AI', icon: '🤖' },
  ];

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Header */}
      <header className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 sticky top-0 z-40">
        <div className="max-w-lg mx-auto px-4 py-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xl">🏏</span>
            <span className="font-bold text-lg bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent">
              Krikbuzz Live
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setSoundEnabled(!soundEnabled)} className="text-sm" title={soundEnabled ? 'Mute' : 'Unmute'}>
              {soundEnabled ? '🔊' : '🔇'}
            </button>
            <div className="flex items-center gap-1">
              <span className={`w-2 h-2 rounded-full ${connected ? 'bg-green-500' : 'bg-red-500'}`} />
              <span className="text-xs text-gray-500">
                {replaying ? 'Syncing...' : connected ? 'Live' : 'Offline'}
              </span>
            </div>
            {user ? (
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-gray-600 dark:text-gray-400">{user.name}</span>
                <button onClick={() => { logout(); setUser(null); setUserPredictions([]); }} className="text-xs text-red-500">Exit</button>
              </div>
            ) : (
              <button onClick={() => setShowAuth(true)} className="px-3 py-1 rounded-full bg-blue-500 text-white text-xs font-medium">
                Log In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Notification */}
      {notification && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 animate-bounce">
          <div className="bg-black/80 text-white px-4 py-2 rounded-full text-sm font-medium shadow-lg backdrop-blur-sm">
            {notification}
          </div>
        </div>
      )}

      {/* Main content */}
      <main className="max-w-lg mx-auto px-4 py-4 pb-24 space-y-4">
        <Scoreboard scorecard={scorecard} team1={TEAM1} team2={TEAM2} matchStatus={matchStatus} />
        <ShareScore scorecard={scorecard} team1={TEAM1} team2={TEAM2} />

        {inningsSummary && (
          <div className="bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-xl p-3">
            <h4 className="text-xs font-semibold text-yellow-700 dark:text-yellow-400 uppercase mb-1">AI Innings Summary</h4>
            <p className="text-sm text-yellow-800 dark:text-yellow-200">{inningsSummary}</p>
          </div>
        )}

        {tab === 'live' && (
          <>
            <ManhattanChart balls={balls} currentInnings={scorecard?.innings || 1} />
            <BallFeed balls={balls} commentaries={commentaries} />
          </>
        )}

        {tab === 'scorecard' && (
          <>
            <ScorecardDetail balls={balls} team1={TEAM1} team2={TEAM2} />
            <PartnershipTracker balls={balls} currentInnings={scorecard?.innings || 1} />
          </>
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
          <>
            <VoiceAsk matchId={MATCH_ID} />
            <AskMatch matchId={MATCH_ID} />
          </>
        )}
      </main>

      {/* Bottom nav */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 z-40 safe-area-pb">
        <div className="max-w-lg mx-auto flex">
          {tabs.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex-1 flex flex-col items-center py-2 transition-colors ${
                tab === t.id ? 'text-blue-600 dark:text-blue-400' : 'text-gray-400 hover:text-gray-600'
              }`}
            >
              <span className="text-lg">{t.icon}</span>
              <span className="text-[10px] font-medium mt-0.5">{t.label}</span>
            </button>
          ))}
        </div>
      </nav>

      {showAuth && <AuthModal onAuth={handleAuth} onClose={() => setShowAuth(false)} />}
    </div>
  );
}
