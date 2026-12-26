'use client';
import { TEAMS } from '@/lib/derive';
import { store } from '@/lib/store';
import { toast } from '@/lib/toast';
import { Icon } from './Icon';

export function ShareButton() {
  const share = async () => {
    const s = store.get().state?.score;
    const text = s ? `${TEAMS[s.battingTeam].name} ${s.runs}/${s.wickets} after ${s.overs} overs${s.need ? `, need ${s.need} from ${s.ballsLeft} balls` : ''}. Watch every ball:` : 'Watch every ball live:';
    try {
      if (navigator.share) await navigator.share({ title: 'Krikbuzz Live', text, url: location.origin });
      else { await navigator.clipboard.writeText(`${text} ${location.origin}`); toast('Score and link copied'); }
    } catch (e) { if ((e as Error).name !== 'AbortError') toast('Your browser blocked copying the link'); }
  };
  return <button className="tool" onClick={share} aria-label="Share the score"><Icon name="share" /></button>;
}
