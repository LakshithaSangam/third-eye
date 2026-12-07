import { cn } from '@/lib/utils'

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-lg bg-ink/[0.06]',
        'after:absolute after:inset-0 after:-translate-x-full after:animate-shimmer',
        'after:bg-gradient-to-r after:from-transparent after:via-ink/[0.07] after:to-transparent',
        className,
      )}
    />
  )
}

export function SkeletonStat() {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between">
        <Skeleton className="h-9 w-9 rounded-[7px]" />
        <Skeleton className="h-3 w-6" />
      </div>
      <Skeleton className="mt-4 h-3 w-24" />
      <Skeleton className="mt-3 h-8 w-16" />
      <Skeleton className="mt-3 h-3 w-32" />
    </div>
  )
}

export function SkeletonRow() {
  return (
    <div className="flex items-center gap-4 border-b border-line px-5 py-4 last:border-0">
      <Skeleton className="h-12 w-16 rounded-lg" />
      <div className="flex-1">
        <Skeleton className="h-3.5 w-2/3" />
        <Skeleton className="mt-2 h-3 w-1/3" />
      </div>
      <Skeleton className="h-6 w-20 rounded-pill" />
    </div>
  )
}
