import type { Metadata } from 'next';
import { Scorecard } from '@/components/Scorecard';
import { Strip } from '@/components/Strip';
export const metadata: Metadata = { title: 'Scorecard', description: 'The full scorecard, updated on every ball. It still opens when you are offline.' };
export default function Page() {
  return <><Strip /><div className="wrap page"><h1>Scorecard</h1><p className="lede">Who made the runs, who took the wickets, and how each batter got out. It updates on every ball, and once you have opened it, it stays on your phone even with no signal.</p><Scorecard /></div></>;
}
