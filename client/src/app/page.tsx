import Image from 'next/image';
import Link from 'next/link';
import { Token } from '@/components/bits';
import { AskSample, Lately, Practice, TinBoard } from '@/components/Home';
import drone from '@/images/ground.webp';
import four from '@/images/boundary.webp';

export default function HomePage() {
  return (
    <>
      <section className="hero">
        <div className="wrap">
          <div className="hero-say">
            <h1>The cricket match that never stops</h1>
            <p>Two made-up teams, the Golconda Comets and the Konkan Tides, play T20 here all day and all night. Watch every ball in 3D, guess how many runs come next, and argue about it with whoever else is watching.</p>
            <div className="hero-do">
              <Link className="btn big" href="/match">Watch the match</Link>
              <a className="textbtn" href="#play">What can I do here?</a>
            </div>
            <p className="small">Free. You do not need an account to watch, and you do not need to know cricket.</p>
          </div>
          <TinBoard />
        </div>
      </section>

      <figure className="ground">
        <Image src={drone} alt="The Deccan Oval from the air, half the crowd in orange and half in blue" sizes="100vw" />
        <figcaption>The Deccan Oval. It does not exist, but the crowd in it moves when you cheer.</figcaption>
      </figure>

      <section className="what" id="play">
        <div className="wrap">
          <h2 className="shout">So what is this?</h2>
          <p className="long">A computer plays a full match of cricket, one ball every three seconds. It is the same match for everybody who opens this page, like a TV channel. A match takes about twelve minutes, then the next one starts. While it is on, there are four things you can do.</p>
        </div>
      </section>

      <section className="do wrap">
        <div className="do-pic"><Image src={four} alt="A ball crossing the rope for four, with the boundary boards flashing" sizes="(max-width: 940px) 100vw, 620px" /></div>
        <div className="do-txt">
          <h2>Watch it</h2>
          <p>Every ball is played out on the ground with the score underneath. Look from the TV camera, from behind the bowler or from the sky. Missed something? Press replay on any ball.</p>
          <p>If your internet drops, nothing is lost. You get the balls you missed when you are back.</p>
          <p><Link className="textbtn" href="/match">Go to the match</Link></p>
        </div>
      </section>

      <section className="guess">
        <div className="wrap">
          <div>
            <h2 className="shout">Guess the next over</h2>
            <p>An over is six balls. Before each one starts, say how many runs it will bring. Get it right for 10 points, or 3 if you are one box off. The best guessers are on the <Link href="/predictions">leaderboard</Link>.</p>
            <p>Try one now. This over is already done, so you find out straight away.</p>
          </div>
          <Practice />
        </div>
      </section>

      <section className="do flip wrap">
        <div className="do-pic"><AskSample /></div>
        <div className="do-txt">
          <h2>Ask it anything about the match</h2>
          <p>Type a question or say it out loud. The answer is worked out from the balls that were really bowled. If the match cannot answer it, it tells you so and does not make something up.</p>
          <p>There is a chat next to it for everything else, and two big buttons to cheer for your side. Pick a team. It is more fun.</p>
        </div>
      </section>

      <section className="basics" id="new">
        <div className="wrap">
          <h2 className="shout">New to cricket?</h2>
          <p className="long">This is all you need to follow along.</p>
          <div className="basics-grid">
            <div>
              <h3>What the circles mean</h3>
              <p>Each circle is one ball.</p>
              <dl className="key">
                <div><dt><Token label="1" kind="run" /></dt><dd>The batter hit it and ran. The number is how many runs.</dd></div>
                <div><dt><Token label="0" kind="dot" /></dt><dd>Nothing happened. Good for the bowler.</dd></div>
                <div><dt><Token label="4" kind="four" /></dt><dd>The ball rolled over the edge of the ground. Four runs.</dd></div>
                <div><dt><Token label="6" kind="six" /></dt><dd>It flew over without touching the grass. Six, the best there is.</dd></div>
                <div><dt><Token label="W" kind="wicket" /></dt><dd>Wicket. The batter is out and has to leave.</dd></div>
                <div><dt><Token label="wd" kind="extra" /></dt><dd>A bad ball. The batting side gets a run for free.</dd></div>
              </dl>
            </div>
            <div>
              <h3>How to read a score</h3>
              <div className="read fig" aria-label="142 for 3 after 16.2 overs"><span>142<i>runs made</i></span><span>/3<i>batters out</i></span><span>16.2<i>overs bowled</i></span></div>
              <h3 style={{ marginTop: 30 }}>How somebody wins</h3>
              <p>One team bats for 20 overs, which is 120 balls, and makes as many runs as it can. It has to stop early if 10 batters get out. Then the other team bats and tries to beat that number.</p>
              <h3 style={{ marginTop: 26 }}>Is this real?</h3>
              <p>No. The players are invented and a computer decides each ball, with odds set to feel like a real T20.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="end wrap">
        <div>
          <h2>How the last few went</h2>
          <Lately />
          <p style={{ marginTop: 18 }}><Link className="textbtn" href="/results">All past matches</Link></p>
        </div>
        <div className="join">
          <h2 className="shout">Your seat is free</h2>
          <p>Make an account to win points, chat and ask questions. It takes a name, an email and a password.</p>
          <Link className="btn big" href="/signup">Create an account</Link>
        </div>
      </section>
    </>
  );
}
