/**
 * Load check against any running server:  npm run load -- http://localhost:4000 50 30
 * Opens N fans, follows the match for some seconds, then drops half of them and checks their replay.
 */
import WebSocket from 'ws';

const [url = 'http://localhost:4000', count = '50', seconds = '30'] = process.argv.slice(2);
const N = Number(count);
const ws = `${url.replace(/^http/, 'ws')}/ws?matchId=demo`;
interface Fan { socket: WebSocket; balls: Map<number, number>; replayed: number[]; order: number[] }

function open(query = ''): Promise<Fan> {
  return new Promise((resolve, reject) => {
    const fan: Fan = { socket: new WebSocket(ws + query), balls: new Map(), replayed: [], order: [] };
    fan.socket.on('message', (raw) => {
      const now = performance.now();
      const m = JSON.parse(String(raw));
      if (m.type !== 'ball') return;
      fan.order.push(m.seq);
      if (m.replay) fan.replayed.push(m.seq); else fan.balls.set(m.seq, now);
    });
    fan.socket.once('open', () => resolve(fan));
    fan.socket.once('error', reject);
  });
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const round = (n: number) => Math.round(n * 10) / 10;

async function main() {
  const began = performance.now();
  const fans = await Promise.all(Array.from({ length: N }, () => open()));
  console.log(`${N} fans connected in ${round(performance.now() - began)} ms`);
  await wait(Number(seconds) * 1000);

  // Only balls that everybody was connected for, leaving out one that may still be arriving.
  const first = Math.max(...fans.map((f) => f.order[0] ?? Infinity));
  const last = Math.min(...fans.map((f) => f.order[f.order.length - 1] ?? 0));
  const spreads: number[] = [];
  let missing = 0;
  for (let seq = first; seq <= last; seq++) {
    const times = fans.map((f) => f.balls.get(seq)).filter((t): t is number => t !== undefined);
    missing += N - times.length;
    if (times.length) spreads.push(Math.max(...times) - Math.min(...times));
  }
  const arrivals = [...fans[0].balls.values()];
  const gaps = arrivals.slice(1).map((t, i) => t - arrivals[i]);
  spreads.sort((a, b) => a - b);
  console.log(`balls ${first}..${last}: ${missing} missing deliveries out of ${spreads.length * N}`);
  console.log(`first fan to last fan: median ${round(spreads[Math.floor(spreads.length / 2)] ?? 0)} ms, worst ${round(spreads[spreads.length - 1] ?? 0)} ms`);
  console.log(`time between balls: ${round(Math.min(...gaps))} to ${round(Math.max(...gaps))} ms`);

  const half = fans.slice(0, Math.ceil(N / 2));
  half.forEach((f) => f.socket.terminate());
  await wait(8000);
  const back = await Promise.all(half.map((f) => open(`&since=${f.order[f.order.length - 1]}`)));
  await wait(6000);
  const broken = back.filter((f, i) => f.order.some((seq, n) => seq !== half[i].order[half[i].order.length - 1] + 1 + n)).length;
  console.log(`${half.length} fans reconnected after 8 s: ${back[0].replayed.length} balls replayed each, ${broken} fans with a gap or wrong order`);
  [...fans, ...back].forEach((f) => f.socket.terminate());
  process.exit(missing || broken ? 1 : 0);
}
main().catch((err) => { console.error(err.message); process.exit(1); });
