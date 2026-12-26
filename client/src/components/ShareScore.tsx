'use client';

import { Scorecard } from '@/hooks/useMatchWebSocket';

interface Props {
  scorecard: Scorecard | null;
  team1: string;
  team2: string;
}

export default function ShareScore({ scorecard, team1, team2 }: Props) {
  if (!scorecard) return null;

  const battingTeam = scorecard.innings === 1 ? team1 : team2;

  const shareText = [
    `🏏 ${battingTeam}: ${scorecard.runs}/${scorecard.wickets} (${scorecard.overs} ov)`,
    `CRR: ${scorecard.runRate}`,
    scorecard.target ? `Target: ${scorecard.target} | Need: ${scorecard.remaining}` : '',
    `Follow live on Krikbuzz Live!`,
  ].filter(Boolean).join('\n');

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Krikbuzz Live Score',
          text: shareText,
        });
      } catch {
        // User cancelled
      }
    } else {
      // Fallback: copy to clipboard
      await navigator.clipboard.writeText(shareText);
      alert('Score copied to clipboard!');
    }
  };

  return (
    <button
      onClick={handleShare}
      className="w-full py-2.5 rounded-xl bg-gray-100 dark:bg-gray-700 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors flex items-center justify-center gap-2"
    >
      <span>📤</span>
      Share Score
    </button>
  );
}
