import { createContext, useContext, useMemo, useState } from 'react';

const Ctx = createContext(null);
// Defaults are the dataset's reference date (15 Dec 2026), not the computer's clock.
export function PlanningProvider({ children }) {
  const [month, setMonth] = useState('2026-12');
  const [asOfDate, setAsOfDate] = useState('2026-12-15');
  const value = useMemo(() => ({ month, setMonth, asOfDate, setAsOfDate }), [month, asOfDate]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const usePlanning = () => useContext(Ctx);
