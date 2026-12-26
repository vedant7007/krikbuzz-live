'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { createWebSocket } from '@/lib/api';

export interface Ball {
  match_id: string;
  seq: number;
  innings: number;
  over_number: number;
  ball_number: number;
  is_legal: boolean;
  runs: number;
  extras: number;
  extra_type: string | null;
  is_wicket: boolean;
  wicket_type: string | null;
  batsman: string;
  bowler: string;
  non_striker: string;
  commentary?: string;
  scorecard?: Scorecard;
  overComplete?: boolean;
}

export interface Scorecard {
  innings: number;
  runs: number;
  wickets: number;
  overs: string;
  runRate: string;
  batsman: string;
  nonStriker: string;
  bowler: string;
  currentOver: number;
  target?: number;
  remaining?: number;
  requiredRunRate?: string;
}

export interface ChatMessage {
  id: number;
  userName: string;
  text: string;
  createdAt: string;
}

type WSMessageHandler = {
  onBall?: (ball: Ball, replay: boolean) => void;
  onCommentary?: (seq: number, text: string) => void;
  onChat?: (message: ChatMessage) => void;
  onPredictionSettled?: (data: any) => void;
  onInningsBreak?: (data: any) => void;
  onMatchComplete?: (data: any) => void;
  onInningsSummary?: (data: any) => void;
  onMatchReset?: () => void;
  onReplayComplete?: (lastSeq: number) => void;
};

export function useMatchWebSocket(matchId: string, handlers: WSMessageHandler) {
  const wsRef = useRef<WebSocket | null>(null);
  const lastSeqRef = useRef<number>(0);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout>(undefined);
  const reconnectAttemptsRef = useRef(0);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const [connected, setConnected] = useState(false);
  const [replaying, setReplaying] = useState(false);

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    const ws = createWebSocket(matchId, lastSeqRef.current);

    ws.onopen = () => {
      setConnected(true);
      setReplaying(true);
      reconnectAttemptsRef.current = 0;
      console.log(`WS connected to match ${matchId}, since=${lastSeqRef.current}`);
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);

        switch (data.type) {
          case 'connected':
            break;

          case 'ball': {
            const ball = data.ball as Ball;
            // Client-side dedup
            if (data.seq <= lastSeqRef.current) break;
            lastSeqRef.current = data.seq;
            handlersRef.current.onBall?.(ball, !!data.replay);
            break;
          }

          case 'commentary':
            handlersRef.current.onCommentary?.(data.seq, data.text);
            break;

          case 'chat':
            handlersRef.current.onChat?.(data.message);
            break;

          case 'prediction_settled':
            handlersRef.current.onPredictionSettled?.(data);
            break;

          case 'innings_break':
            handlersRef.current.onInningsBreak?.(data);
            break;

          case 'match_complete':
            handlersRef.current.onMatchComplete?.(data);
            break;

          case 'innings_summary':
            handlersRef.current.onInningsSummary?.(data);
            break;

          case 'match_reset':
            lastSeqRef.current = 0;
            handlersRef.current.onMatchReset?.();
            break;

          case 'replay_complete':
            setReplaying(false);
            handlersRef.current.onReplayComplete?.(data.lastSeq);
            break;
        }
      } catch (err) {
        console.error('WS message parse error:', err);
      }
    };

    ws.onclose = () => {
      setConnected(false);
      setReplaying(false);

      // Exponential backoff reconnect
      const delay = Math.min(1000 * Math.pow(2, reconnectAttemptsRef.current), 30000);
      reconnectAttemptsRef.current++;
      console.log(`WS disconnected, reconnecting in ${delay}ms...`);
      reconnectTimeoutRef.current = setTimeout(connect, delay);
    };

    ws.onerror = (err) => {
      console.error('WS error:', err);
    };

    wsRef.current = ws;
  }, [matchId]);

  useEffect(() => {
    connect();

    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (wsRef.current) {
        wsRef.current.onclose = null; // prevent reconnect on cleanup
        wsRef.current.close();
      }
    };
  }, [connect]);

  return { connected, replaying };
}
