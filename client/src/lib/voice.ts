/** Speech in and out, using what the browser already has. */
interface Rec { lang: string; interimResults: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null }
type RecCtor = new () => Rec;

export const canListen = () => typeof window !== 'undefined' && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);

export function listen(on: { text: (t: string, final: boolean) => void; end: () => void; error: (message: string) => void }) {
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  const rec = new (w.SpeechRecognition ?? w.webkitSpeechRecognition)!();
  rec.lang = 'en-IN';
  rec.interimResults = true;
  rec.onresult = e => { const r = e.results[e.results.length - 1]; on.text(r[0].transcript, r.isFinal); };
  rec.onend = on.end;
  rec.onerror = e => {
    if (e.error === 'not-allowed') on.error('The microphone is blocked. Allow it in your browser settings, or type your question.');
    else if (e.error === 'no-speech') on.error('Nothing was heard. Tap the microphone and ask again.');
    else if (e.error !== 'aborted') on.error('Voice is not working right now. Type your question instead.');
  };
  rec.start();
  return () => rec.stop();
}

export function speak(text: string) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-IN';
  u.voice = speechSynthesis.getVoices().find(v => v.lang.replace('_', '-') === 'en-IN') ?? null;
  speechSynthesis.speak(u);
}
