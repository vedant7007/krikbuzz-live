'use client';

import { useState } from 'react';
import { signup, login } from '@/lib/api';

interface Props {
  onAuth: () => void;
  onClose: () => void;
}

export default function AuthModal({ onAuth, onClose }: Props) {
  const [isLogin, setIsLogin] = useState(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      if (isLogin) {
        await login(email, password);
      } else {
        await signup(name, email, password);
      }
      onAuth();
    } catch (err: any) {
      setError(err.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div
        className="relative w-full max-w-sm rounded-t-2xl sm:rounded-2xl p-6 animate-slide-up"
        style={{ background: '#1a2236', border: '1px solid rgba(148, 163, 184, 0.1)' }}
        onClick={e => e.stopPropagation()}
      >
        <button onClick={onClose} className="absolute top-4 right-4 text-slate-500 hover:text-white transition-colors text-lg">x</button>

        <h2 className="text-lg font-bold text-white mb-1">{isLogin ? 'Welcome back' : 'Join the match'}</h2>
        <p className="text-[13px] text-slate-500 mb-5">{isLogin ? 'Sign in to predict and chat' : 'Create your fan account'}</p>

        <form onSubmit={handleSubmit} className="space-y-3">
          {!isLogin && (
            <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder="Your name" required
              className="w-full px-4 py-3 rounded-xl text-[14px] text-white placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500/50"
              style={{ background: 'rgba(15, 23, 42, 0.8)', border: '1px solid rgba(148, 163, 184, 0.1)' }} />
          )}
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Email" required
            className="w-full px-4 py-3 rounded-xl text-[14px] text-white placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500/50"
            style={{ background: 'rgba(15, 23, 42, 0.8)', border: '1px solid rgba(148, 163, 184, 0.1)' }} />
          <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Password" required minLength={6}
            className="w-full px-4 py-3 rounded-xl text-[14px] text-white placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500/50"
            style={{ background: 'rgba(15, 23, 42, 0.8)', border: '1px solid rgba(148, 163, 184, 0.1)' }} />

          {error && <p className="text-[12px] text-red-400">{error}</p>}

          <button type="submit" disabled={loading}
            className="w-full py-3 rounded-xl text-[14px] font-semibold text-white disabled:opacity-50 active:scale-[0.98] transition-all"
            style={{ background: 'linear-gradient(135deg, #22d3ee, #3b82f6)' }}>
            {loading ? 'Please wait...' : isLogin ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <button onClick={() => { setIsLogin(!isLogin); setError(''); }}
          className="w-full text-center text-[12px] text-slate-500 hover:text-cyan-400 mt-4 transition-colors">
          {isLogin ? "Don't have an account? Sign up" : 'Already have an account? Sign in'}
        </button>
      </div>
    </div>
  );
}
