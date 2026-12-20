import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { get } from '../services/api.js';
import { usePlanning } from '../context/PlanningContext.jsx';

const useFor = (key, path, extra = {}, enabled = true) => {
  const { month, asOfDate } = usePlanning();
  const params = { month, asOfDate, ...extra };
  return useQuery({ queryKey: [key, params], queryFn: ({ signal }) => get(path, params, { signal }), enabled, staleTime: 60_000 });
};
export const useDashboard = () => useFor('dashboard', '/dashboard');
export const useReadiness = (view, filters, enabled = true) => useFor(`readiness-${view}`, `/readiness/${view}`, filters, enabled);
export const usePlanLine = (id) => useFor('planline', `/readiness/plan-lines/${id}`, {}, !!id);
export const useChaseList = (filters) => useFor('chase', '/chase-list', filters);
export const useSuppliers = () => useFor('suppliers', '/suppliers');
export const useBacktest = (params) => useQuery({ queryKey: ['backtest', params], queryFn: () => get('/backtest', params), staleTime: 300_000 });
export const useInbox = (filters) => useQuery({ queryKey: ['inbox', filters], queryFn: ({ signal }) => get('/inbox', filters, { signal }), staleTime: 300_000, placeholderData: keepPreviousData });
export const useDataQuality = () => useQuery({ queryKey: ['dq'], queryFn: () => get('/data-quality'), staleTime: 300_000 });
