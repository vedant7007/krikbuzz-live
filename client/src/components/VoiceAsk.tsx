'use client';

import { useState, useRef } from 'react';
import { askTheMatch, isLoggedIn } from '@/lib/api';

export default function VoiceAsk({ matchId }: { matchId: string }) {
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const recognitionRef = useRef<any>(null);

  const startListening = () => {
    if (!isLoggedIn()) return;

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setAnswer('Voice recognition is not supported in this browser.');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onstart = () => {
      setListening(true);
      setTranscript('');
      setAnswer('');
    };

    recognition.onresult = (event: any) => {
      const current = event.results[event.results.length - 1];
      setTranscript(current[0].transcript);

      if (current.isFinal) {
        handleQuestion(current[0].transcript);
      }
    };

    recognition.onerror = () => {
      setListening(false);
    };

    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
  };

  const stopListening = () => {
    recognitionRef.current?.stop();
    setListening(false);
  };

  const handleQuestion = async (question: string) => {
    setLoading(true);
    try {
      const { answer: ans } = await askTheMatch(matchId, question);
      setAnswer(ans);
      speakAnswer(ans);
    } catch {
      setAnswer('Could not get an answer right now.');
    } finally {
      setLoading(false);
    }
  };

  const speakAnswer = (text: string) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-IN';
    utterance.rate = 1.1;
    utterance.pitch = 1;

    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);

    window.speechSynthesis.speak(utterance);
  };

  return (
    <div className="bg-gradient-to-br from-indigo-50 to-blue-50 dark:from-indigo-900/20 dark:to-blue-900/20 rounded-xl p-4 shadow-sm">
      <div className="text-center mb-3">
        <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-1">
          Voice Ask the Match
        </h3>
        <p className="text-xs text-gray-400">Tap the mic and ask your question</p>
      </div>

      <div className="flex flex-col items-center gap-3">
        <button
          onClick={listening ? stopListening : startListening}
          disabled={loading || !isLoggedIn()}
          className={`w-16 h-16 rounded-full flex items-center justify-center transition-all shadow-lg ${
            listening
              ? 'bg-red-500 animate-pulse scale-110'
              : 'bg-blue-500 hover:bg-blue-600 active:scale-95'
          } text-white text-2xl disabled:opacity-50`}
        >
          {listening ? '🔴' : loading ? '...' : '🎤'}
        </button>

        {transcript && (
          <div className="bg-white dark:bg-gray-800 rounded-lg px-3 py-2 w-full text-sm text-gray-700 dark:text-gray-300 text-center">
            "{transcript}"
          </div>
        )}

        {answer && (
          <div className="bg-white dark:bg-gray-800 rounded-lg px-3 py-2 w-full">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-sm">{speaking ? '🔊' : '🤖'}</span>
              <span className="text-xs font-medium text-gray-500">AI Answer</span>
            </div>
            <p className="text-sm text-gray-800 dark:text-gray-200">{answer}</p>
          </div>
        )}
      </div>
    </div>
  );
}
