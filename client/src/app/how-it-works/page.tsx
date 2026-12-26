import type { Metadata } from 'next';
import { EngineFacts, Lab } from '@/components/Lab';
export const metadata: Metadata = { title: 'Under the hood', description: 'How every ball reaches every fan, what happens when you lose signal, and how the AI is kept honest.' };
export default function Page() {
  return (
    <div className="wrap page">
      <h1>Under the hood</h1>
      <p className="lede">This page is for the curious. A ball is bowled, given a number, saved, and sent to every open screen at the same moment. These figures are from the server right now.</p>
      <EngineFacts />
      <Lab />
      <div className="qa">
        <div><h3>What if I lose signal?</h3><p>Your browser remembers the number of the last ball it got. When it reconnects it asks for everything after that number. The server sends the missed balls in order and holds any new ones until you have caught up.</p></div>
        <div><h3>Can the AI make up a stat?</h3><p>It never does the counting. The server works out every figure from the stored balls and hands them over. The reply is then checked, and if it contains a number that is not in those facts it is thrown away. Opinions it cannot back up are cut too.</p></div>
        <div><h3>Why does the score wait for the bat?</h3><p>The result reaches you before the ball on screen meets the bat. The score holds for about half a second so it does not spoil the shot.</p></div>
        <div><h3>What does the Cheer button do?</h3><p>Every press goes to the server, is added up once a second, and moves that team&apos;s part of the crowd on everyone&apos;s screen.</p></div>
        <div><h3>What would break first at 100,000 fans?</h3><p>One server cannot hold that many open lines. The match engine publishes each ball once, and more servers can listen and share the fans between them.</p></div>
        <div><h3>Is this a real match?</h3><p>No. The teams and players are invented and the match is simulated ball by ball, with a new one starting as soon as the last one ends.</p></div>
      </div>
    </div>
  );
}
