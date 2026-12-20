import { AlertTriangle, Loader2, Inbox } from 'lucide-react';
export const LoadingState = ({ label = 'Loading…' }) => (<div role="status" className="flex items-center gap-2 p-6 text-slate-600"><Loader2 className="animate-spin" size={18} />{label}</div>);
export const ErrorState = ({ error }) => (<div role="alert" className="flex items-center gap-2 p-4 m-4 rounded-md bg-red-50 border border-red-200 text-red-800"><AlertTriangle size={18} />{error?.message || 'Something went wrong'}</div>);
export const EmptyState = ({ children = 'Nothing to show.' }) => (<div className="flex items-center gap-2 p-6 text-slate-500"><Inbox size={18} />{children}</div>);
export function Query({ q, children }) {
  if (q.isLoading) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} />;
  return children(q.data);
}
