import { useEffect, useState } from 'react';
import { Wind, CheckCircle2 } from 'lucide-react';

interface GroundingPacerProps {
  arousalLevel: number;
  onComplete: () => void;
}

const TOTAL_SECONDS = 60;

function getPhase(elapsed: number): {
  label: string;
  instruction: string;
  scaleClass: string;
} {
  // 14-second cycle: 4s inhale, 4s hold, 6s slow exhale
  const cyclePos = elapsed % 14;
  if (cyclePos < 4) {
    return {
      label: 'Inhale gently',
      instruction: 'Breathe in slowly through your nose, letting your ribs expand.',
      scaleClass: 'scale-110 opacity-100',
    };
  }
  if (cyclePos < 8) {
    return {
      label: 'Hold softly',
      instruction: 'Unclench your jaw and drop your shoulders away from your ears.',
      scaleClass: 'scale-110 opacity-90',
    };
  }
  return {
    label: 'Long slow exhale',
    instruction: 'Exhale longer than you inhaled to signal safety to your nervous system.',
    scaleClass: 'scale-90 opacity-75',
  };
}

export function GroundingPacer({ arousalLevel, onComplete }: GroundingPacerProps) {
  const [secondsLeft, setSecondsLeft] = useState(TOTAL_SECONDS);
  const [running, setRunning] = useState(true);

  useEffect(() => {
    if (!running || secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running, secondsLeft]);

  const elapsed = TOTAL_SECONDS - secondsLeft;
  const phase = getPhase(elapsed);
  const finished = secondsLeft === 0;

  return (
    <div
      className="bg-[#EEF2F7] border border-[#CBD5E1] rounded-2xl p-6 space-y-5"
      role="region"
      aria-label="60-Second Nervous-System Grounding Pacer"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-[#334155]">
            <Wind className="w-4 h-4" aria-hidden="true" />
            <span>Gottman Physiological Soothing · Heat rated {arousalLevel}/10</span>
          </div>
          <h3 className="text-xl font-medium text-[#1E242B]">
            60-Second Nervous-System Grounding Pacer
          </h3>
          <p className="text-sm text-[#55606B] max-w-xl">
            When emotional heat reaches 7 or higher, the body enters fight-or-flight and
            constructive listening narrows. Take one quiet minute before curating what to share.
          </p>
        </div>
        <div className="font-mono tabular-nums text-2xl font-medium text-[#334155]">
          0:{String(secondsLeft).padStart(2, '0')}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-6 py-2">
        <div className="relative flex items-center justify-center w-28 h-28 shrink-0">
          <div
            className={`w-24 h-24 rounded-full bg-[#334155]/12 border border-[#334155]/30 flex items-center justify-center transition-transform duration-1000 ${
              finished ? 'scale-100 opacity-100' : phase.scaleClass
            }`}
          >
            <div className="w-12 h-12 rounded-full bg-[#334155]/20 flex items-center justify-center">
              {finished ? (
                <CheckCircle2 className="w-6 h-6 text-[#4A6B5D]" aria-hidden="true" />
              ) : (
                <span className="text-xs font-medium text-[#1E242B]">
                  {phase.label.split(' ')[0]}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-2 text-center sm:text-left">
          <p className="text-base font-semibold text-[#1E242B]">
            {finished ? 'Nervous system reset complete' : phase.label}
          </p>
          <p className="text-sm text-[#55606B] max-w-md">
            {finished
              ? 'Notice your breath and shoulders. You are ready to review your private reflection and curate your message.'
              : phase.instruction}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        {!finished && (
          <button
            type="button"
            onClick={() => setRunning((r) => !r)}
            className="min-h-[40px] px-4 py-2 text-sm font-medium rounded-xl border border-[#CBD5E1] bg-white text-[#1E242B] hover:bg-[#FAF8F5] whitespace-nowrap"
          >
            {running ? 'Pause Pacer' : 'Resume Pacer'}
          </button>
        )}
        <button
          type="button"
          onClick={onComplete}
          className={`min-h-[40px] px-5 py-2 text-sm font-medium rounded-xl whitespace-nowrap ${
            finished
              ? 'bg-[#4A6B5D] text-white hover:bg-[#385347]'
              : 'bg-[#334155] text-white hover:bg-[#1E293B]'
          }`}
        >
          {finished
            ? 'Continue to Safe Curation'
            : 'I Feel Grounded — Unlock Curation'}
        </button>
      </div>
    </div>
  );
}
