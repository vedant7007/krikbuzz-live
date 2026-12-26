import Link from 'next/link';
export default function NotFound() {
  return <div className="wrap page"><h1>That page has been bowled</h1><p className="lede">There is nothing at this address. The match is still on, though.</p><p style={{ marginTop: 24 }}><Link className="btn" href="/">Go to the live match</Link></p></div>;
}
