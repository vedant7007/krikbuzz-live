import type { Metadata } from 'next';
import { Leaderboard } from '@/components/Leaderboard';
import { Strip } from '@/components/Strip';
export const metadata: Metadata = { title: 'Guess the over', description: 'Say how many runs the next six balls will bring, win points and climb the leaderboard.' };
export default function Page() {
  return <><Strip /><div className="wrap page"><h1>Guess the over</h1><p className="lede">An over is six balls. Before one starts, say how many runs it will bring. The right box is 10 points, the box next to it is 3. You get one guess for each over, and it closes when the first ball is bowled.</p><Leaderboard /></div></>;
}
