export const ENDPOINTS = [
  ['get', '/api/health', 'Service health'], ['get', '/api/dashboard', 'Monthly summary (month, asOfDate)'], ['get', '/api/readiness/monthly', 'Month readiness'],
  ['get', '/api/readiness/daily', 'Daily breakdown (filters: date, soId, fgCode)'], ['get', '/api/readiness/orders', 'Order breakdown'], ['get', '/api/readiness/products', 'Product breakdown'],
  ['get', '/api/readiness/plan-lines/{id}', 'Detailed score explanation for one plan line'], ['get', '/api/orders/{id}', 'Sales order details'], ['get', '/api/materials/{id}', 'Material availability'],
  ['get', '/api/purchase-orders/{id}', 'Procurement details'], ['get', '/api/suppliers', 'Supplier performance'], ['get', '/api/suppliers/{id}', 'Supplier details'],
  ['get', '/api/chase-list', 'Ranked corrective actions'], ['post', '/api/scenarios/simulate', 'What-if simulation'], ['get', '/api/backtest', 'Historical evaluation'],
  ['get', '/api/inbox', 'Bonus Value Chain Inbox'], ['get', '/api/data-quality', 'Data quality report'],
];
export const openApi = {
  openapi: '3.0.3', info: { title: 'Destila Plan Readiness API', version: '1.0.0', description: 'Explainable production-plan readiness and decision intelligence.' },
  paths: Object.fromEntries(ENDPOINTS.map(([m, p, s]) => [p, { [m]: { summary: s, responses: { 200: { description: 'OK' }, 400: { description: 'Invalid parameters' } } } }])),
};
