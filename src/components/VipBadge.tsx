/** VIP 限定歌曲的統一標註。 */
export default function VipBadge({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded border border-amber-400/50 bg-amber-400/10 px-1 text-[10px] font-medium leading-4 text-amber-400 ${className}`}
    >
      VIP
    </span>
  );
}
