import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { readAllTables } from '../../server/src/ingestion/csv-reader.js';
import { buildDataset } from '../../server/src/services/dataset.service.js';
import { getActions, getContext } from '../../server/src/services/cache.service.js';
import { readinessView, planLineDetail, suppliers } from '../../server/src/services/dashboard.service.js';
import { simulate } from '../../server/src/services/scenario.service.js';
import { inbox } from '../../server/src/services/inbox.service.js';
import { PlanningProvider, usePlanning } from '../src/context/PlanningContext.jsx';
import WhatIfPage from '../src/pages/WhatIfPage.jsx';
import ChaseListPage from '../src/pages/ChaseListPage.jsx';
import ValueChainInboxPage from '../src/pages/ValueChainInboxPage.jsx';
import ProductionExplorerPage from '../src/pages/ProductionExplorerPage.jsx';
import SuppliersPage from '../src/pages/SuppliersPage.jsx';
import PageErrorBoundary from '../src/components/common/PageErrorBoundary.jsx';
import { get, post } from '../src/services/api.js';

vi.mock('../src/services/api.js', () => ({ get: vi.fn(), post: vi.fn() }));
// The chart container has no real geometry in jsdom. The production Vite build checks actual charts.
vi.mock('recharts', () => Object.fromEntries(['Bar','BarChart','CartesianGrid','Legend','ResponsiveContainer','Tooltip','XAxis','YAxis'].map(n => [n, () => null])));

const DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), '../data');
const haveData = existsSync(path.join(DATA_DIR,'tables','bom.csv'));
const ds = haveData ? buildDataset(readAllTables(DATA_DIR)) : null;
const ctx = { month:'2026-12', asOfDate:'2026-12-15' };
const actions = ds ? getActions(ds,ctx) : [];
const distinct = [...new Map(actions.map(a=>[a.actionType,a])).values()];
let clients = [];

function Controls() {
  const {month,asOfDate,setMonth,setAsOfDate}=usePlanning();
  return <><label>Test month<select value={month} onChange={e=>setMonth(e.target.value)}><option>2026-12</option><option>2027-01</option></select></label>
    <label>Test date<input type="date" value={asOfDate} onChange={e=>setAsOfDate(e.target.value)} /></label></>;
}
function mount(element, initialEntries=['/'], routes = null) {
  const client = new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0},mutations:{retry:false}}});
  clients.push(client);
  return render(<QueryClientProvider client={client}><PlanningProvider><MemoryRouter initialEntries={initialEntries}><Controls/>{routes || element}</MemoryRouter></PlanningProvider></QueryClientProvider>);
}
const scenarioList = () => screen.queryByRole('list', {name:'Active scenario changes'});
const hasResult = () => screen.findByRole('region',{name:'Scenario result'});
const input = (label,value) => fireEvent.change(screen.getByLabelText(label),{target:{value}});
const button = (name) => fireEvent.click(screen.getByRole('button',{name}));
const addInventory = (rm='RM-GLS-75S',qty='1000') => { input('Raw material code',rm); input('Quantity',qty); button('Add change'); };
const switchMonth = (value='2027-01') => input('Test month',value);
const deferred = () => { let resolve; const promise=new Promise(r=>{resolve=r}); return {promise,resolve}; };
function response(body) {return {month:body.month,asOfDate:body.asOfDate,baseline:{readinessScore:23.88,expectedOnTimeQty:6030,valueAtRisk:173400000},scenario:{readinessScore:26.41,expectedOnTimeQty:6670,valueAtRisk:168000000},readinessImprovementPoints:2.53,additionalBuildableUnits:640,valueUnlocked:5441000,dailyComparison:[],affectedOrders:[],remainingBottlenecks:[],assumptions:[]};}
beforeEach(() => {
  get.mockReset(); post.mockReset();
  get.mockImplementation(async (endpoint, params={}) => {
    if (!ds) return {rows:[]};
    if(endpoint==='/chase-list') {
      const all=getActions(ds,params);
      return { ...params,rows:all,facets:{owners:[],suppliers:[],actionTypes:[...new Set(all.map(a=>a.actionType))]},candidateCount:all[0]?.candidateCount,evaluatedCount:all[0]?.evaluatedCount,candidateLimitReached:all[0]?.candidateLimitReached,caveat:'Ranked actions' };
    }
    if(endpoint==='/inbox') return inbox(ds,params);
    if(endpoint.startsWith('/readiness/plan-lines/')) return planLineDetail(ds,params,endpoint.split('/').at(-1));
    if(endpoint.startsWith('/readiness/')) return readinessView(ds,params,endpoint.split('/').at(-1));
    if(endpoint==='/suppliers') return suppliers(ds,params);
    throw new Error('Unexpected endpoint '+endpoint);
  });
  post.mockImplementation(async (_endpoint,body) => ds ? simulate(ds,body,undefined,getContext(ds,body)) : response(body));
});
afterEach(()=>{cleanup(); clients.forEach(c=>c.clear()); clients=[];});

describe.skipIf(!haveData)('real-data page integrations (API boundary mocked with the real services)', () => {
  // The actual December chase list contains five distinct evaluated action types.
  it.each(haveData ? distinct.map(a=>[a.actionType,a]) : [['data absent',null]])('opens %s from the actual chase list and matches evaluated impact',async (_type,a)=>{
    mount(null,['/chase'],<Routes><Route path="/chase" element={<ChaseListPage/>}/><Route path="/what-if" element={<WhatIfPage/>}/></Routes>);
    const row=(await screen.findByText(a.title,{exact:true})).closest('tr');
    fireEvent.click(within(row).getByRole('button',{name:'What-if'}));
    await hasResult();
    expect(screen.getByText('Replaying ranked action:')).toBeTruthy();
    expect(scenarioList().children.length).toBe(a.scenarioChanges.length);
    const body=post.mock.calls.at(-1)[1];
    expect(body.changes).toEqual(a.scenarioChanges);
    const r=simulate(ds,body,undefined,getContext(ds,body));
    expect(r.readinessImprovementPoints).toBeCloseTo(a.impactPercentagePoints,8);
  },15000);
  it('adds real inventory, combines with an expedite, reruns, removes and resets',async ()=>{
    mount(<WhatIfPage/>);
    addInventory(); await hasResult();
    expect(scenarioList().children.length).toBe(1);
    input('Change','EXPEDITE_PO');input('PO line IDs (comma-separated)','PO-4827-3');input('Expected usable date','2026-12-21');button('Add change');
    await waitFor(()=>expect(scenarioList().children.length).toBe(2));
    button('Re-run'); await hasResult();
    expect(post.mock.calls.at(-1)[1].changes.length).toBe(2);
    fireEvent.click(screen.getAllByRole('button',{name:'Remove change'})[1]);
    await waitFor(()=>expect(scenarioList().children.length).toBe(1));
    button('Reset'); expect(scenarioList()).toBeNull();
    expect(screen.queryByRole('region',{name:'Scenario result'})).toBeNull();
    expect(screen.getByLabelText('Raw material code').value).toBe('');
  });
  it.each([
    ['REALLOCATE_STOCK', {'Raw material':'RM-GLS-75S','Quantity':'800','From order':'SO-172','To order':'SO-168'}],
    ['RAISE_PO', {'Raw material code':'RM-COL-2000','Quantity':'550','Usable from':'2026-12-25','Reserve for order (optional)':'SO-167'}],
    ['MOVE_PO_DATE', {'PO line id':'PO-4827-3','New promised date':'2026-12-16'}],
    ['APPROVE_PO', {'PO id':'PO-4785','Approval date':'2026-12-15'}],
    ['CLEAR_QUALITY', {'Receipt id':'GRN-01173','Passed quantity':'147','Usable from':'2026-12-16'}],
    ['APPROVE_BOM', {'Finished product':'CH-90-BC','BOM version':'1'}],
  ])('manually submits %s with valid real-data IDs',async(type, fields)=>{
    mount(<WhatIfPage/>);
    input('Change',type);
    for(const [label,value] of Object.entries(fields)) input(label,value);
    button('Add change');await hasResult();
    expect(scenarioList().children.length).toBe(1);
    expect(post.mock.calls.at(-1)[1].changes[0].type).toBe(type);
  });
  it('rejects invalid syntax and unknown material without committing; keeps previous valid change',async ()=>{
    mount(<WhatIfPage/>);
    addInventory('', '0'); expect(await screen.findByRole('alert')).toBeTruthy();
    expect(post).not.toHaveBeenCalled(); expect(scenarioList()).toBeNull();
    addInventory('RM-GLS-75S'); await hasResult();
    addInventory('RM-DOES-NOT-EXIST'); await screen.findByText(/not a known raw material/);
    expect(scenarioList().children.length).toBe(1);
    expect(screen.getByRole('region',{name:'Scenario result'})).toBeTruthy();
  });
  it('rejects conflicting PO changes and unsupported transfers without committing',async ()=>{
    mount(<WhatIfPage/>);
    input('Change','EXPEDITE_PO');input('PO line IDs (comma-separated)','PO-4827-3');input('Expected usable date','2026-12-21');button('Add change');await hasResult();
    button('Add change');await screen.findByText(/Conflicting or duplicate scenario change/);
    expect(scenarioList().children.length).toBe(1);
    input('Change','REALLOCATE_STOCK');input('Raw material','RM-GLS-75S');input('Quantity','1000000000');input('From order','SO-172');input('To order','SO-168');button('Add change');
    await screen.findByText(/Insufficient opening reserved stock/);
    expect(scenarioList().children.length).toBe(1);
  });
  it('expands customer, sales order, product, material, all 518 leaves, collapse and filter',async ()=>{
    const {container}=mount(<ValueChainInboxPage/>);
    const root=await screen.findByRole('button',{name:/Homeline Retail customer/});
    fireEvent.click(root);
    const order=await screen.findByRole('button',{name:/SO-184 due/});fireEvent.click(order);
    const product=screen.getAllByRole('button',{name:/build.*qty.*at risk/})[0];fireEvent.click(product);
    fireEvent.click(screen.getAllByRole('button',{name:/ part \d/})[0]);
    expect(container.querySelectorAll('[data-problem-id]').length).toBeGreaterThan(0);
    button('Expand all');expect(container.querySelectorAll('[data-problem-id]').length).toBe(518);
    button('Collapse all');expect(container.querySelectorAll('[data-problem-id]').length).toBe(0);
    input('Supplier','Apex Filters');
    await waitFor(()=>expect(container.textContent).toContain('17'));
    await waitFor(()=>expect(screen.queryByRole('status')).toBeNull());
    button('Expand all');expect(container.querySelectorAll('[data-problem-id]').length).toBe(17);
    button('Show flat list');expect(container.querySelectorAll('[data-problem-id]').length).toBe(17);
    input('Search','ZZZ999');await screen.findByText('No problems match these filters.');
    expect(container.querySelectorAll('[data-problem-id]').length).toBe(0);
    button('Clear'); await waitFor(()=>expect(container.querySelectorAll('[data-problem-id]').length).toBe(518));
  },20000);
  const descend=async depth=>{
    if(depth>=1) fireEvent.click(await screen.findByText('15 Dec',{exact:true}));
    if(depth>=2) fireEvent.click(await screen.findByText('SO-156',{exact:true}));
    if(depth>=3) fireEvent.click(await screen.findByText('CH-75-BS',{exact:true}));
    if(depth>=4) fireEvent.click(await screen.findByText('PL-00423',{exact:true}));
  };
  it.each([1,2,3,4])('resets drill-down at depth %d before requesting new month',async depth=>{
    mount(<ProductionExplorerPage/>);
    await descend(depth);
    if(depth===4) await screen.findByText('Control board BLDC',{exact:true});
    else await screen.findByText(['','Sales orders on this day','Finished products in this order','Plan lines'][depth],{exact:true});
    switchMonth();
    await screen.findByText('Build days',{exact:true});
    await screen.findByText('01 Jan',{exact:true});
    const jan=get.mock.calls.filter(([,params])=>params?.month==='2027-01');
    expect(jan.length).toBeGreaterThan(0);
    expect(jan.every(([url,p])=>url==='/readiness/daily'&&!p.date&&!p.soId&&!p.fgCode)).toBe(true);
    const nav=screen.getByRole('navigation',{name:'Breadcrumb'});
    expect(within(nav).getAllByRole('button').length).toBe(1);
  });
  it('opens relevant supplier and breadcrumb returns to parent',async ()=>{
    mount(null,['/explorer'],<Routes><Route path="/explorer" element={<ProductionExplorerPage/>}/><Route path="/suppliers" element={<SuppliersPage/>}/></Routes>);
    await descend(4);
    const rm=await screen.findByText('Control board BLDC',{exact:true});
    fireEvent.click(within(rm.closest('tr')).getByRole('button',{name:'Purchase orders'}));
    expect(screen.getByText('PO-4969',{exact:true})).toBeTruthy();
    fireEvent.click(screen.getByRole('link',{name:'Shenzhen Brightway PCB'}));
    await screen.findByText('Supplier: Shenzhen Brightway PCB');
    expect(screen.getAllByText('Shenzhen Brightway PCB',{exact:true}).length).toBe(1);
    button('Show all suppliers');
    expect(await screen.findByText('Sunrise Glass Works',{exact:true})).toBeTruthy();
  });
  it('breadcrumb navigates from plan detail to day and month', async ()=>{
    mount(<ProductionExplorerPage/>);await descend(4);await screen.findByText('Control board BLDC');
    const nav=screen.getByRole('navigation',{name:'Breadcrumb'});
    fireEvent.click(within(nav).getByRole('button',{name:'15 Dec'}));
    await screen.findByText('Sales orders on this day');
    fireEvent.click(within(nav).getByRole('button',{name:'2026-12'}));
    await screen.findByText('Build days');
  });
  it.each([
    ['missed','2026-12','2026-12-15','07 Dec','SO-159','IC-2000-B','PL-00461',/scheduled build date has passed. Material readiness forecasting/,12],
    ['completed','2026-12','2026-12-15','01 Dec','SO-159','IC-2000-B','PL-00456',/fully built. No additional production/,12],
    ['unreported','2026-12','2026-12-20','15 Dec','SO-156','CH-75-BS','PL-00423',/actual production reporting is incomplete/,19],
    ['blocked','2027-01','2026-12-15','27 Jan','SO-194','HB-4B-BR','PL-00775',/until the bill of materials is valid and approved/,13],
  ])('explains an empty forecast for %s lines and labels the reference BOM',async (_status,month,asOf,day,so,fg,line,message,partCount)=>{
    mount(<ProductionExplorerPage/>);
    if(month!==ctx.month) switchMonth(month);
    if(asOf!==ctx.asOfDate) input('Test date',asOf);
    for(const label of [day,so,fg,line]) fireEvent.click(await screen.findByText(label,{exact:true}));
    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.queryByRole('table',{name:'Forecast material readiness'})).toBeNull();
    const bom=screen.getByRole('table',{name:'Reference BOM requirements'});
    expect(within(bom).getAllByRole('row').length).toBe(partCount+1);
    expect(screen.getByText(/Historical BOM versions, actual material consumption/)).toBeTruthy();
    expect(within(bom).queryByText('Shortage')).toBeNull();
    if(line==='PL-00461') expect(screen.getByText('130.0',{exact:true})).toBeTruthy();
  });
  it('shows actual forecast material rows for a 21 Dec future plan line',async ()=>{
    mount(<ProductionExplorerPage/>);
    for(const label of ['21 Dec','SO-167','IC-2000-B','PL-00507']) fireEvent.click(await screen.findByText(label,{exact:true}));
    const table=await screen.findByRole('table',{name:'Forecast material readiness'});
    expect(within(table).getAllByRole('row').length).toBe(13);
    expect(within(table).getByText('Induction coil 2000W')).toBeTruthy();
    expect(screen.queryByRole('table',{name:'Reference BOM requirements'})).toBeNull();
  });
});

describe('request lifecycle and error containment',()=>{
  it('aborts old simulations when dates or month change, and resets defaults',async ()=>{
    const old=deferred();
    get.mockResolvedValue({rows:[]});
    post.mockImplementationOnce(()=>old.promise);
    mount(<WhatIfPage/>);
    addInventory(); await screen.findByRole('status');
    const signal=post.mock.calls[0][2].signal;
    switchMonth();
    expect(signal.aborted).toBe(true);
    await act(async()=>old.resolve(response(ctx)));
    expect(scenarioList()).toBeNull();
    expect(screen.queryByRole('region',{name:'Scenario result'})).toBeNull();
    input('Test date','2026-12-10');
    expect(screen.getByLabelText('Usable from').value).toBe('2026-12-13');
  });
  it('clears replay banner and results on reset and ignores late response',async ()=>{
    get.mockResolvedValue({rows:[]});
    const entry={pathname:'/what-if',state:{...ctx,title:'Example replay',changes:[{type:'EXPEDITE_PO',poLineIds:['PO-4827-3'],expectedUsableDate:'2026-12-21'}]}};
    post.mockImplementationOnce(async (_p,b)=>response(b));
    mount(<WhatIfPage/>,[entry]);await hasResult();
    expect(screen.getByText('Example replay')).toBeTruthy();
    const old=deferred();post.mockImplementationOnce(()=>old.promise);button('Re-run');await screen.findByRole('status');
    button('Reset'); await act(async()=>old.resolve(response(ctx)));
    expect(screen.queryByText('Example replay')).toBeNull();
    expect(scenarioList()).toBeNull();
    expect(screen.queryByRole('region',{name:'Scenario result'})).toBeNull();
    switchMonth();switchMonth('2026-12');
    expect(post.mock.calls.length).toBe(2);
  });
  it('contains render failures without hiding navigation and offers retry',()=>{
    const consoleSpy=vi.spyOn(console,'error').mockImplementation(()=>{});
    let broken=true;
    function Broken(){ if(broken) throw new Error('test crash'); return <p>Recovered</p>; }
    try {
      mount(<><p>Persistent navigation</p><PageErrorBoundary><Broken/></PageErrorBoundary></>);
      expect(screen.getByRole('alert')).toBeTruthy(); expect(screen.getByText('Persistent navigation')).toBeTruthy();
      broken=false;button('Retry page');expect(screen.getByText('Recovered')).toBeTruthy();
    } finally { consoleSpy.mockRestore(); }
  });
});
