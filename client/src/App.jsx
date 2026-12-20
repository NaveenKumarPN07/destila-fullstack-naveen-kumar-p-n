import { Route, Routes } from 'react-router-dom';
import AppLayout from './layouts/AppLayout.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import ProductionExplorerPage from './pages/ProductionExplorerPage.jsx';
import ChaseListPage from './pages/ChaseListPage.jsx';
import WhatIfPage from './pages/WhatIfPage.jsx';
import BacktestPage from './pages/BacktestPage.jsx';
import SuppliersPage from './pages/SuppliersPage.jsx';
import ValueChainInboxPage from './pages/ValueChainInboxPage.jsx';
import DataQualityPage from './pages/DataQualityPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<DashboardPage />} />
        <Route path="explorer" element={<ProductionExplorerPage />} />
        <Route path="chase" element={<ChaseListPage />} />
        <Route path="what-if" element={<WhatIfPage />} />
        <Route path="backtest" element={<BacktestPage />} />
        <Route path="suppliers" element={<SuppliersPage />} />
        <Route path="inbox" element={<ValueChainInboxPage />} />
        <Route path="data-quality" element={<DataQualityPage />} />
      </Route>
    </Routes>
  );
}
