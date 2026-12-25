/** Quanto falta para a meta. Só o desenho: o número está sempre escrito por perto. */
export function GoalBar({ percent, onPaper, className = '' }: { percent: number; onPaper: boolean; className?: string }) {
  return (
    <span className={`block h-1 overflow-hidden rounded-full ${onPaper ? 'bg-tinta/20' : 'bg-papel/20'} ${className}`} aria-hidden="true">
      <span className={`block h-full rounded-full ${onPaper ? 'bg-cobalto' : 'bg-ouro'}`} style={{ width: `${percent}%` }} data-meta={percent} />
    </span>
  );
}
