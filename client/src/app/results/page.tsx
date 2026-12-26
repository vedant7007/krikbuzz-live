import type { Metadata } from 'next';
import { Results } from '@/components/Results';
export const metadata: Metadata = { title: 'Results', description: 'Every recent match between the Golconda Comets and the Konkan Tides.' };
export default function Page() { return <div className="wrap page"><h1>Results</h1><Results /></div>; }
