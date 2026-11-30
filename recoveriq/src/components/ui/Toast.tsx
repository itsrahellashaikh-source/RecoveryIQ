import { useState, useCallback } from 'react';
import { CheckCircle, XCircle, AlertTriangle, Info, X } from 'lucide-react';
import { cn } from '../../utils/formatters';

type ToastType = 'success' | 'error' | 'warning' | 'info';

interface ToastMessage {
  id: string;
  type: ToastType;
  title: string;
  description?: string;
}

const toastConfig = {
  success: { icon: CheckCircle, color: 'text-teal-400', border: 'border-teal-400/20' },
  error: { icon: XCircle, color: 'text-red-400', border: 'border-red-400/20' },
  warning: { icon: AlertTriangle, color: 'text-amber-400', border: 'border-amber-400/20' },
  info: { icon: Info, color: 'text-cyan-400', border: 'border-cyan-400/20' },
};

export function ToastContainer({ toasts, onRemove }: { toasts: ToastMessage[]; onRemove: (id: string) => void }) {
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-80">
      {toasts.map(toast => {
        const config = toastConfig[toast.type];
        const Icon = config.icon;
        return (
          <div key={toast.id} className={cn('bg-[#101F31] border rounded-lg p-4 flex gap-3 shadow-xl', config.border)}>
            <Icon size={16} className={cn('mt-0.5 shrink-0', config.color)} />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-slate-200">{toast.title}</div>
              {toast.description && <div className="text-xs text-slate-500 mt-0.5">{toast.description}</div>}
            </div>
            <button onClick={() => onRemove(toast.id)} className="text-slate-500 hover:text-slate-300">
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function useToast() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const toast = useCallback((type: ToastType, title: string, description?: string) => {
    const id = Math.random().toString(36).slice(2);
    setToasts(prev => [...prev, { id, type, title, description }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  return { toasts, toast, removeToast };
}
