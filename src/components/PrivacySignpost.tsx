import { Lock, ShieldCheck, Sparkles, Users } from 'lucide-react';

export function PrivateVaultSignpost({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`flex items-center gap-2 text-[#334155] ${
        compact ? 'text-xs' : 'text-[13px]'
      }`}
    >
      <Lock className="w-3.5 h-3.5 shrink-0 text-[#334155]" aria-hidden="true" />
      <span className="font-medium">
        Private to You — Your partner never sees this
      </span>
    </div>
  );
}

export function PreviewSignpost({
  partnerName,
  compact = false,
}: {
  partnerName?: string | null;
  compact?: boolean;
}) {
  const label = partnerName
    ? `Preview — Shared with ${partnerName} only after you click Approve`
    : 'Preview — Kept private until you link a partner and click Approve';

  return (
    <div
      className={`flex items-center gap-2 text-[#385347] ${
        compact ? 'text-xs' : 'text-[13px]'
      }`}
    >
      <Sparkles className="w-3.5 h-3.5 shrink-0 text-[#4A6B5D]" aria-hidden="true" />
      <span className="font-medium">{label}</span>
    </div>
  );
}

export function SharedSpaceSignpost({
  partnerName,
}: {
  partnerName?: string | null;
}) {
  return (
    <div className="flex items-center gap-2 text-[13px] text-[#385347]">
      {partnerName ? (
        <Users className="w-3.5 h-3.5 shrink-0 text-[#4A6B5D]" aria-hidden="true" />
      ) : (
        <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[#4A6B5D]" aria-hidden="true" />
      )}
      <span className="font-medium">
        {partnerName
          ? `Shared Space with ${partnerName} — Only author-approved reflections appear here`
          : 'Solo Rehearsal Mode — Practice safely before inviting a partner'}
      </span>
    </div>
  );
}
