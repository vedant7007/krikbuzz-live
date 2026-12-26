'use client';

import { useState, useRef, useEffect } from 'react';
import { sendChatMessage, getChatMessages, isLoggedIn } from '@/lib/api';
import { ChatMessage } from '@/hooks/useMatchWebSocket';

interface Props {
  matchId: string;
  wsMessages: ChatMessage[];
}

export default function FanChat({ matchId, wsMessages }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const seenIds = useRef(new Set<number>());

  // Load initial messages
  useEffect(() => {
    getChatMessages(matchId, 50).then(data => {
      setMessages(data.messages);
      data.messages.forEach(m => seenIds.current.add(m.id));
    }).catch(console.error);
  }, [matchId]);

  // Add WebSocket messages
  useEffect(() => {
    const newMessages = wsMessages.filter(m => !seenIds.current.has(m.id));
    if (newMessages.length > 0) {
      newMessages.forEach(m => seenIds.current.add(m.id));
      setMessages(prev => [...prev, ...newMessages].slice(-200));
    }
  }, [wsMessages]);

  // Auto-scroll
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || sending) return;
    if (!isLoggedIn()) {
      setError('Please log in to chat');
      return;
    }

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
    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm flex flex-col h-[400px]">
      <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider px-4 py-3 border-b border-gray-100 dark:border-gray-700">
        Fan Chat
      </h3>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-2 space-y-2">
        {messages.length === 0 ? (
          <div className="text-center text-gray-400 text-sm py-8">
            No messages yet. Start the conversation!
          </div>
        ) : (
          messages.map((msg, idx) => (
            <div key={msg.id || idx} className="flex gap-2">
              <div className="w-7 h-7 rounded-full bg-blue-500 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                {msg.userName?.charAt(0)?.toUpperCase() || '?'}
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  {msg.userName}
                </span>
                <p className="text-sm text-gray-800 dark:text-gray-200 break-words">
                  {msg.text}
                </p>
              </div>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="p-3 border-t border-gray-100 dark:border-gray-700">
        {error && (
          <p className="text-xs text-red-500 mb-1">{error}</p>
        )}
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSend()}
            placeholder={isLoggedIn() ? "Type a message..." : "Log in to chat"}
            disabled={!isLoggedIn() || sending}
            maxLength={500}
            className="flex-1 px-3 py-2 rounded-lg bg-gray-100 dark:bg-gray-700 text-sm text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || sending || !isLoggedIn()}
            className="px-4 py-2 rounded-lg bg-blue-500 text-white text-sm font-medium hover:bg-blue-600 active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {sending ? '...' : 'Send'}
          </button>
        </div>
      </div>
    </div>
  );
}
