export function LoadingState({ message = 'Loading...' }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center h-48 gap-3">
      <div className="w-8 h-8 border-2 border-cyan-400/30 border-t-cyan-400 rounded-full animate-spin" />
      <div className="text-sm text-slate-500">{message}</div>
    </div>
  );
}

export function SkeletonRow() {
  return (
    <div className="flex gap-4 p-4 animate-pulse">
      <div className="h-4 bg-slate-700/50 rounded w-24" />
      <div className="h-4 bg-slate-700/50 rounded w-32" />
      <div className="h-4 bg-slate-700/50 rounded w-20" />
      <div className="h-4 bg-slate-700/50 rounded flex-1" />
    </div>
  );
}

export function PageLoader() {
  return (
    <div className="flex items-center justify-center h-full min-h-screen">
      <div className="text-center">
        <div className="w-10 h-10 border-2 border-cyan-400/30 border-t-cyan-400 rounded-full animate-spin mx-auto mb-4" />
        <div className="text-sm text-slate-500">Loading RecoverIQ...</div>
      </div>
    </div>
  );
}

export function EmptyState({ title, description, icon }: { title: string; description?: string; icon?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center h-48 gap-2 text-center px-4">
      {icon && <div className="text-slate-600 mb-2">{icon}</div>}
      <div className="text-sm font-medium text-slate-400">{title}</div>
      {description && <div className="text-xs text-slate-600">{description}</div>}
    </div>
  );
}
