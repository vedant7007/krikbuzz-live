import type { Metadata } from 'next';
import { Leaderboard } from '@/components/Leaderboard';
import { Strip } from '@/components/Strip';
export const metadata: Metadata = { title: 'Predictions', description: 'Call the runs in the next over and climb the leaderboard.' };
export default function Page() {
  return <><Strip /><div className="wrap page"><h1>Call the next over</h1><p className="lede">Say how many runs the next over will go for before its first ball. Get it right for 10 points, land one bracket away for 3. One call per over, locked the moment the over starts.</p><Leaderboard /></div></>;
}
