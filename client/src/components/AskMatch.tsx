'use client';

import { useState } from 'react';
import { askTheMatch, isLoggedIn } from '@/lib/api';

interface QA {
  question: string;
  answer: string;
}

export default function AskMatch({ matchId }: { matchId: string }) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<QA[]>([]);
  const [error, setError] = useState('');

  const suggestions = [
    "Who's the top scorer?",
    "How many wickets?",
    "Current run rate?",
    "Total boundaries?",
    "Who is bowling?",
  ];

  const handleAsk = async (question: string) => {
    if (!question.trim() || loading) return;
    if (!isLoggedIn()) { setError('Sign in to ask questions'); return; }
    setLoading(true);
    setError('');
    try {
      const { answer } = await askTheMatch(matchId, question.trim());
      setHistory(prev => [...prev, { question: question.trim(), answer }]);
      setInput('');
    } catch (err: any) {
      setError(err.message || 'Failed to get answer');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl overflow-hidden" style={{ background: '#111827', border: '1px solid rgba(148, 163, 184, 0.08)' }}>
      <div className="px-4 py-3 flex items-center gap-2" style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.06)' }}>
        <span className="text-sm">✨</span>
        <h3 className="text-[10px] font-semibold text-slate-500 uppercase tracking-[0.15em]">
          Ask the Match
        </h3>
        <span className="ml-auto text-[9px] text-cyan-500/50 font-medium uppercase tracking-wider">AI Powered</span>
      </div>

      {/* Quick suggestions */}
      <div className="px-3 py-2.5 flex gap-1.5 overflow-x-auto scrollbar-hide">
        {suggestions.map(s => (
          <button
            key={s}
            onClick={() => handleAsk(s)}
            disabled={loading}
            className="whitespace-nowrap px-3 py-1.5 rounded-full text-[11px] font-medium transition-all disabled:opacity-40 active:scale-95"
            style={{ background: 'rgba(34, 211, 238, 0.08)', color: 'rgb(34, 211, 238)', border: '1px solid rgba(34, 211, 238, 0.15)' }}
          >
            {s}
          </button>
        ))}
      </div>

      {/* History */}
      <div className="max-h-[280px] overflow-y-auto px-3 py-2 space-y-3 custom-scroll">
        {history.map((qa, idx) => (
          <div key={idx} className="space-y-2 animate-fade-in">
            <div className="flex justify-end">
              <div className="text-[13px] px-3.5 py-2 rounded-2xl rounded-tr-sm max-w-[85%] text-white font-medium" style={{ background: 'linear-gradient(135deg, #22d3ee, #3b82f6)' }}>
                {qa.question}
              </div>
            </div>
            <div className="flex justify-start">
              <div className="text-[13px] px-3.5 py-2 rounded-2xl rounded-tl-sm max-w-[85%] text-slate-300 leading-relaxed" style={{ background: 'rgba(30, 41, 59, 0.8)', border: '1px solid rgba(148, 163, 184, 0.06)' }}>
                {qa.answer}
              </div>
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="text-[13px] px-3.5 py-2.5 rounded-2xl rounded-tl-sm text-cyan-400/60" style={{ background: 'rgba(30, 41, 59, 0.8)', border: '1px solid rgba(148, 163, 184, 0.06)' }}>
              <span className="inline-flex gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400/60 animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400/60 animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400/60 animate-bounce" style={{ animationDelay: '300ms' }} />
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Input */}
      <div className="p-3" style={{ borderTop: '1px solid rgba(148, 163, 184, 0.06)' }}>
        {error && <p className="text-[11px] text-red-400 mb-1.5">{error}</p>}
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleAsk(input)}
            placeholder="Ask about the match..."
            disabled={loading || !isLoggedIn()}
            className="flex-1 px-3.5 py-2.5 rounded-xl text-[13px] text-white placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500/50 disabled:opacity-40 transition-all"
            style={{ background: 'rgba(30, 41, 59, 0.8)', border: '1px solid rgba(148, 163, 184, 0.08)' }}
          />
          <button
            onClick={() => handleAsk(input)}
            disabled={!input.trim() || loading || !isLoggedIn()}
            className="px-4 py-2.5 rounded-xl text-[13px] font-semibold text-white transition-all disabled:opacity-30 active:scale-95"
            style={{ background: 'linear-gradient(135deg, #22d3ee, #3b82f6)' }}
          >
            Ask
          </button>
        </div>
      </div>
    </div>
  );
}
