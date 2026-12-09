import { useState } from 'react';
import { BookOpen, Wind } from 'lucide-react';

interface QuickHideScreenProps {
  onReturn: () => void;
}

/**
 * Discreet Quick-Hide neutral screen (triggered via Esc key or subtle header button).
 * Presents a calm, mundane personal journaling & breathing notes surface without
 * deleting any underlying application state.
 */
export function QuickHideScreen({ onReturn }: QuickHideScreenProps) {
  const [note, setNote] = useState(
    'Morning reading notes:\n- Pick up groceries on Thursday afternoon\n- Walk 25 minutes before dinner\n- Stretch shoulders and take five slow breaths between meetings'
  );

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1E242B] flex flex-col">
      <header className="border-b border-[#E6E1D8] bg-white px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2 text-base font-medium font-editorial text-[#1E242B]">
          <BookOpen className="w-4 h-4 text-[#55606B]" aria-hidden="true" />
          <span>Daily Reflection Notes</span>
        </div>
        <button
          type="button"
          onClick={onReturn}
          className="text-xs text-[#55606B] hover:text-[#1E242B] underline underline-offset-4"
        >
          Return to Workspace
        </button>
      </header>

      <main className="max-w-3xl w-full mx-auto px-6 py-10 space-y-8 flex-1">
        <section className="space-y-2">
          <p className="text-xs text-[#55606B]">
            Personal Scratchpad · Local session only
          </p>
          <h1 className="text-3xl font-medium text-[#1E242B]">
            Today’s Quiet Notes
          </h1>
        </section>

        <section className="bg-white border border-[#E6E1D8] rounded-2xl p-6 space-y-4">
          <label
            htmlFor="neutral-scratchpad"
            className="block text-sm font-medium text-[#1E242B]"
          >
            Errands, reading list, and breathing reminders
          </label>
          <textarea
            id="neutral-scratchpad"
            rows={8}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] p-4 text-sm leading-relaxed text-[#1E242B]"
          />
        </section>

        <section className="bg-[#F3EFE8] border border-[#E6E1D8] rounded-2xl p-5 flex items-center gap-4">
          <Wind className="w-5 h-5 text-[#4A6B5D] shrink-0" aria-hidden="true" />
          <p className="text-sm text-[#55606B]">
            Box breathing reminder: Inhale for 4 counts, hold for 4 counts, exhale
            for 6 counts. Press <strong className="text-[#1E242B]">Esc</strong> or
            click Return above whenever you want to resume.
          </p>
        </section>
      </main>
    </div>
  );
}
