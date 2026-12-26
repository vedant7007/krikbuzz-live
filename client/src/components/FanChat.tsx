'use client';

import { useState, useRef, useEffect } from 'react';
import { sendChatMessage, getChatMessages, isLoggedIn } from '@/lib/api';
import { ChatMessage } from '@/hooks/useMatchWebSocket';

interface Props {
  matchId: string;
  wsMessages: ChatMessage[];
}

const chatColors = [
  'from-cyan-400 to-blue-500',
  'from-purple-400 to-pink-500',
  'from-emerald-400 to-cyan-500',
  'from-orange-400 to-red-500',
  'from-blue-400 to-indigo-500',
  'from-pink-400 to-rose-500',
];

function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < (name?.length || 0); i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return chatColors[Math.abs(hash) % chatColors.length];
}

export default function FanChat({ matchId, wsMessages }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const seenIds = useRef(new Set<number>());

  useEffect(() => {
    getChatMessages(matchId, 50).then(data => {
      setMessages(data.messages);
      data.messages.forEach((m: ChatMessage) => seenIds.current.add(m.id));
    }).catch(console.error);
  }, [matchId]);

  useEffect(() => {
    const newMessages = wsMessages.filter(m => !seenIds.current.has(m.id));
    if (newMessages.length > 0) {
      newMessages.forEach(m => seenIds.current.add(m.id));
      setMessages(prev => [...prev, ...newMessages].slice(-200));
    }
  }, [wsMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || sending) return;
    if (!isLoggedIn()) { setError('Sign in to chat'); return; }
    setSending(true);
    setError('');
    try {
      await sendChatMessage(matchId, input.trim());
      setInput('');
    } catch (err: any) {
      setError(err.message || 'Failed to send');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="rounded-xl overflow-hidden flex flex-col" style={{ background: '#111827', border: '1px solid rgba(148, 163, 184, 0.08)', height: 420 }}>
      <div className="px-4 py-3 flex items-center gap-2" style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.06)' }}>
        <span className="text-sm">💬</span>
        <h3 className="text-[10px] font-semibold text-slate-500 uppercase tracking-[0.15em]">Fan Chat</h3>
        <span className="ml-auto text-[10px] text-slate-600">{messages.length} msgs</span>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-2.5 custom-scroll">
        {messages.length === 0 ? (
          <div className="text-center text-slate-600 text-[13px] py-12">
            Be the first to chat!
          </div>
        ) : (
          messages.map((msg, idx) => (
            <div key={msg.id || idx} className="flex gap-2.5 animate-fade-in">
              <div className={`w-7 h-7 rounded-full bg-gradient-to-br ${getAvatarColor(msg.userName)} flex items-center justify-center text-[10px] font-bold text-white flex-shrink-0`}>
                {msg.userName?.charAt(0)?.toUpperCase() || '?'}
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-[11px] font-semibold text-cyan-400/70">{msg.userName}</span>
                <p className="text-[13px] text-slate-300 break-words leading-snug">{msg.text}</p>
              </div>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      <div className="p-3" style={{ borderTop: '1px solid rgba(148, 163, 184, 0.06)' }}>
        {error && <p className="text-[11px] text-red-400 mb-1.5">{error}</p>}
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSend()}
            placeholder={isLoggedIn() ? "Type a message..." : "Sign in to chat"}
            disabled={!isLoggedIn() || sending}
            maxLength={500}
            className="flex-1 px-3.5 py-2.5 rounded-xl text-[13px] text-white placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500/50 disabled:opacity-40 transition-all"
            style={{ background: 'rgba(30, 41, 59, 0.8)', border: '1px solid rgba(148, 163, 184, 0.08)' }}
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || sending || !isLoggedIn()}
            className="px-4 py-2.5 rounded-xl text-[13px] font-semibold text-white transition-all disabled:opacity-30 active:scale-95"
            style={{ background: 'linear-gradient(135deg, #22d3ee, #3b82f6)' }}
          >
            {sending ? '...' : '→'}
          </button>
        </div>
      </div>
    </div>
  );
}
