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
    "Who is the top scorer?",
    "How many wickets have fallen?",
    "What is the current run rate?",
    "How many boundaries?",
    "Who is bowling?",
  ];

  const handleAsk = async (question: string) => {
    if (!question.trim() || loading) return;
    if (!isLoggedIn()) {
      setError('Please log in to ask questions');
      return;
    }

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
    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700 flex items-center gap-2">
        <span className="text-lg">🤖</span>
        <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
          Ask the Match
        </h3>
      </div>

      {/* Quick suggestions */}
      <div className="px-4 py-2 flex gap-2 overflow-x-auto scrollbar-hide">
        {suggestions.map(s => (
          <button
            key={s}
            onClick={() => handleAsk(s)}
            disabled={loading}
            className="whitespace-nowrap px-3 py-1.5 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      {/* History */}
      <div className="max-h-[300px] overflow-y-auto px-4 py-2 space-y-3">
        {history.map((qa, idx) => (
          <div key={idx} className="space-y-1.5">
            <div className="flex justify-end">
              <div className="bg-blue-500 text-white text-sm px-3 py-2 rounded-2xl rounded-tr-sm max-w-[85%]">
                {qa.question}
              </div>
            </div>
            <div className="flex justify-start">
              <div className="bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200 text-sm px-3 py-2 rounded-2xl rounded-tl-sm max-w-[85%]">
                {qa.answer}
              </div>
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="bg-gray-100 dark:bg-gray-700 text-gray-500 text-sm px-3 py-2 rounded-2xl rounded-tl-sm">
              <span className="animate-pulse">Thinking...</span>
            </div>
          </div>
        )}
      </div>

      {/* Input */}
      <div className="p-3 border-t border-gray-100 dark:border-gray-700">
        {error && <p className="text-xs text-red-500 mb-1">{error}</p>}
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleAsk(input)}
            placeholder="Ask about the match..."
            disabled={loading || !isLoggedIn()}
            className="flex-1 px-3 py-2 rounded-lg bg-gray-100 dark:bg-gray-700 text-sm text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
          />
          <button
            onClick={() => handleAsk(input)}
            disabled={!input.trim() || loading || !isLoggedIn()}
            className="px-4 py-2 rounded-lg bg-blue-500 text-white text-sm font-medium hover:bg-blue-600 active:scale-95 transition-all disabled:opacity-50"
          >
            Ask
          </button>
        </div>
      </div>
    </div>
  );
}
