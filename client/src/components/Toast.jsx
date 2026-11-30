import React from 'react';
import { CheckCircle2, AlertCircle, Info } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function Toast() {
  const { toast } = useApp();
  if (!toast) return null;

  const styles =
    toast.type === 'error'
      ? 'bg-red-700 text-white'
      : toast.type === 'info'
      ? 'bg-[#14532D] text-white'
      : 'bg-[#166534] text-white';

  const Icon =
    toast.type === 'error' ? AlertCircle : toast.type === 'info' ? Info : CheckCircle2;

  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md pointer-events-none no-print">
      <div
        className={`${styles} px-4 py-3 rounded-2xl shadow-lg flex items-center gap-3 text-sm font-medium border border-white/15`}
        role="status"
      >
        <Icon className="w-5 h-5 shrink-0 text-[#FACC15]" />
        <span>{toast.message}</span>
      </div>
    </div>
  );
}
