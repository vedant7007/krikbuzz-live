import type { Metadata } from 'next';
import { Analysis } from '@/components/Charts';
import { Commentary } from '@/components/Commentary';
import { CrowdBar } from '@/components/CrowdBar';
import { Predict } from '@/components/Predict';
import { Stage } from '@/components/Stage';
import { Strip } from '@/components/Strip';
import { Talk } from '@/components/Talk';
import { Tour } from '@/components/Tour';

export const metadata: Metadata = { title: 'Watch live', description: 'The match, ball by ball, on a 3D ground. Guess the next over, chat, and ask what is going on.' };

export default function MatchPage() {
  return (
    <>
      <Strip />
      <Tour />
      <Stage />
      <CrowdBar />
      <nav className="jump" aria-label="On this page">
        <div className="wrap"><a href="#predict">Guess</a><a href="#commentary">Ball by ball</a><a href="#talk">Chat</a><a href="#ask">Ask</a><a href="#charts">Charts</a></div>
      </nav>
      <div className="wrap body live-body">
        <Commentary />
        <aside className="rail" aria-label="Take part"><Predict /><Talk /></aside>
      </div>
      <Analysis />
    </>
  );
}
