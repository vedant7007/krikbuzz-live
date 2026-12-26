/** Small line icons drawn for this site, all on a 20px grid with a 1.75px stroke. */
const paths = {
  replay: <><path d="M4 10a6 6 0 1 1 1.9 4.4" /><path d="M4 5.2V10h4.6" /></>,
  sound: <><path d="M3.5 8v4h3l4 3.2V4.8L6.5 8z" /><path d="M13.2 7.6a3.4 3.4 0 0 1 0 4.8M15.4 5.4a6.5 6.5 0 0 1 0 9.2" /></>,
  mute: <><path d="M3.5 8v4h3l4 3.2V4.8L6.5 8z" /><path d="m13.5 8 4 4m0-4-4 4" /></>,
  mic: <><rect x="7.5" y="2.5" width="5" height="9" rx="2.5" /><path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5" /></>,
  send: <path d="m3.5 10 13-6-4 13-3-5.5zM9.5 11.5l3.5-3.5" />,
  shots: <><circle cx="10" cy="10" r="7" /><path d="M10 13 5.5 5.5M10 13l1.5-9.7M10 13l6-3.5" /></>,
  full: <path d="M3.5 7.5v-4h4M12.5 3.5h4v4M16.5 12.5v4h-4M7.5 16.5h-4v-4" />,
  menu: <path d="M3 6h14M3 10h14M3 14h14" />,
  close: <path d="m5 5 10 10M15 5 5 15" />,
  bell: <><path d="M5.5 8.5a4.5 4.5 0 0 1 9 0c0 4 1.5 5 1.5 5H4s1.5-1 1.5-5z" /><path d="M8.5 16.2a1.7 1.7 0 0 0 3 0" /></>,
  help: <><path d="M7.2 7.6a2.8 2.8 0 1 1 4.3 2.4c-1 .6-1.5 1.1-1.5 2.2" /><path d="M10 15.6v.1" /></>,
  share: <><path d="M10 12.5V3M6.5 6 10 2.8 13.5 6" /><path d="M4 10.5V17h12v-6.5" /></>,
};
export type IconName = keyof typeof paths;
export const Icon = ({ name, size = 20 }: { name: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.750" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
);

/** The mark: a cricket ball seen seam-on. */
export const Mark = ({ size = 30 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="16" r="15" fill="#c8102e" />
    <path d="M9.5 3.5c5.5 7 5.5 18 0 25M22.5 3.5c-5.5 7-5.5 18 0 25" fill="none" stroke="#fff" strokeWidth="2" />
    <path d="M10.2 8.5h4M11.7 13.2h3.3M11.7 18.8h3.3M10.2 23.5h4M17.8 8.5h4M17 13.2h3.3M17 18.8h3.3M17.8 23.5h4" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" opacity=".9" />
  </svg>
);

/** Team crests. */
export function Crest({ team, size = 36 }: { team: 'GOL' | 'KON'; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      {team === 'GOL' ? (
        <><path d="M20 1 37 8v13c0 9-7 15-17 18C10 36 3 30 3 21V8z" fill="#17120e" /><circle cx="25.5" cy="14.5" r="5.5" fill="#f29100" /><path d="M21.5 19 8 32M19 15.5 7.5 24M25 20.5 15.5 34" stroke="#f29100" strokeWidth="2.8" strokeLinecap="round" /></>
      ) : (
        <><path d="M20 1 37 8v13c0 9-7 15-17 18C10 36 3 30 3 21V8z" fill="#fff" /><path d="M4.5 8.6 20 2.3l15.5 6.3V21c0 1.5-.2 2.9-.6 4.2H5.1c-.4-1.3-.6-2.7-.6-4.2z" fill="#2340e8" /><path d="M5 16.5c3.8-4 7.5-4 11.2 0s7.5 4 11.3 0c2.6-2.8 5-3.6 7.5-2.5M5 23c3.8-4 7.5-4 11.2 0s7.5 4 11.3 0c2.6-2.8 5-3.6 7.5-2.5" fill="none" stroke="#fff" strokeWidth="2.6" /><path d="M7 29c4 4.5 8 7 13 8.6 5-1.6 9-4.1 13-8.6z" fill="#2340e8" opacity=".25" /></>
      )}
    </svg>
  );
}
