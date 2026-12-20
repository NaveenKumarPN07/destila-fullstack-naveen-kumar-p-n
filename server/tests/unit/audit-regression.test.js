import test from 'node:test';
import assert from 'node:assert/strict';
import {mini,cfg} from '../fixtures/builder.js';
import {prepareContext,runReadiness} from '../../src/services/readiness.service.js';
import {simulate,changesToMods} from '../../src/services/scenario.service.js';
import {makeCutoff,knownReceipts,classifyCommonMaterials} from '../../src/services/historical-state.service.js';
import {transferReservedStock,buildInitialInventory} from '../../src/services/inventory.service.js';
import {buildSources} from '../../src/services/incoming-stock.service.js';
const req={month:'2026-12',asOfDate:'2026-12-15',cutoffMode:'opening'};
const transfer={type:'REALLOCATE_STOCK',fromSoId:'A',toSoId:'B',rmCode:'RM1',quantity:8,transferDate:'2026-12-15'};
const stock=()=>mini({plan:[{id:'B1',date:'2026-12-20',so:'B',fg:'FG1',qty:65},{id:'A1',date:'2026-12-21',so:'A',fg:'FG1',qty:10}],bom:[{fg:'FG1',rm:'RM1',q:1}],inv:[{rm:'RM1',so:'A',qty:10},{rm:'RM1',qty:50}]});
test('reserved transfers conserve total stock, never draw from free stock and reject cumulative overdrafts',()=>{
 const ctx=prepareContext(stock(),req,cfg);
 const {mods}=changesToMods(ctx,[transfer],cfg);
 const result=runReadiness(ctx,{mods});
 const original=ctx.inventory;assert.equal(original.free.get('RM1'),50);assert.equal(original.reserved.get('A').get('RM1'),10);
 const remainder=(result._alloc.leftover.free.get('RM1')||0)+[...result._alloc.leftover.reserved.values()].reduce((a,m)=>a+(m.get('RM1')||0),0);
 assert.equal(result.summary.materialFeasibleOnTimeQty+remainder,60);
 assert.throws(()=>changesToMods(ctx,[{...transfer,quantity:11}],cfg),/Insufficient/);
 assert.throws(()=>changesToMods(ctx,[transfer,transfer],cfg),/Insufficient/);
 assert.throws(()=>changesToMods(ctx,[{...transfer,transferDate:'2026-12-16'}],cfg),/forecast start/);
 const inv={free:new Map([['RM1',50]]),reserved:new Map([['A',new Map([['RM1',10]])]])};transferReservedStock(inv,{fromSo:'A',toSo:'B',rm:'RM1',qty:8});
 assert.equal(inv.free.get('RM1'),50);assert.equal(inv.reserved.get('A').get('RM1'),2);assert.equal(inv.reserved.get('B').get('RM1'),8);
 assert.throws(()=>transferReservedStock(inv,{fromSo:'A',toSo:'B',rm:'RM1',qty:3}));assert.equal(inv.free.get('RM1'),50);
});
test('expedite replaces existing outstanding PO schedule, without additional inventory',()=>{
 const ds=mini({plan:[{id:'L1',date:'2026-12-21',so:'A',fg:'FG1',qty:100}],bom:[{fg:'FG1',rm:'RM1',q:1}],pos:[{id:'P',so:'A'}],pols:[{id:'PL',po:'P',rm:'RM1',qty:100,promised:'2026-12-30'}]});
 const ctx=prepareContext(ds,req,cfg);const change={type:'EXPEDITE_PO',poLineIds:['PL'],expectedUsableDate:'2026-12-18'};
 const {mods}=changesToMods(ctx,[change],cfg);const sources=buildSources(ctx,mods);
 assert.equal(sources.length,1);assert.equal(sources[0].outQty,100);assert.equal(sources[0].cum('2026-12-17'),0);assert.ok(sources[0].cum('2027-01-01')<=100);
 assert.throws(()=>changesToMods(ctx,[change,change],cfg),/duplicate/);
 assert.throws(()=>changesToMods(ctx,[{...change,expectedUsableDate:'2026-02-30'}],cfg),/valid date/);
});
test('historical common-parts policy ignores future POs and snapshots',()=>{
 const base={inv:[{rm:'RM1',qty:5,date:'2026-12-01'}]};
 const a=mini(base), b=mini({...base,inv:[...base.inv,{rm:'RM1',so:'A',qty:20,date:'2026-12-30'}],pos:[{id:'P',created:'2026-12-20 10:00'}],pols:[{id:'PL',po:'P',rm:'RM1',qty:2,promised:'2026-12-30'}]});
 const cutoff=makeCutoff({asOfDate:'2026-12-15',mode:'opening'});
 assert.deepEqual([...classifyCommonMaterials(a,cutoff)],['RM1']);assert.deepEqual([...classifyCommonMaterials(b,cutoff)],['RM1']);
});
test('opening stock is known today, but end-of-day does not forecast today',()=>{
 const ds=mini({plan:[{id:'L',date:'2026-12-15',so:'A',fg:'FG1',qty:5}],bom:[{fg:'FG1',rm:'RM1',q:1}],inv:[{rm:'RM1',qty:50}],actuals:[{date:'2026-12-15',so:'A',fg:'FG1',qty:1}]});
 const before=runReadiness(prepareContext(ds,req,cfg)), end=runReadiness(prepareContext(ds,{...req,cutoffMode:'endOfDay'},cfg));
 assert.equal(before.summary.actualOnTimeQty,0);assert.equal(before.summary.expectedOnTimeQty,5);
 assert.equal(end.summary.actualOnTimeQty,1);assert.equal(end.summary.expectedOnTimeQty,1);assert.equal(end.summary.unreportedQty,4);
});
test('future QC revisions cannot overwrite known acceptance',()=>{
 const ds=mini({pos:[{id:'P',so:'A'}],pols:[{id:'PL',po:'P',rm:'RM1',qty:100,promised:'2026-12-10'}],receipts:[{id:'R',line:'PL',gate:'2026-12-11',grn:'2026-12-20',qty:100}],qc:[{receipt:'R',at:'2026-12-12 09:00',passed:80,rejected:20},{receipt:'R',at:'2026-12-18 09:00',passed:95,rejected:5}],plan:[{id:'L',date:'2026-12-25',so:'A',fg:'FG',qty:100}],bom:[{fg:'FG',rm:'RM1',q:1}]});
 const ctx=prepareContext(ds,req,cfg);
 assert.equal(knownReceipts(ds,ctx.cutoff).list[0].qc.passed,80);
 const clear={type:'CLEAR_QUALITY',receiptId:'R',passedQuantity:80,usableDate:'2026-12-16'};
 assert.throws(()=>changesToMods(ctx,[{...clear,passedQuantity:90}],cfg));
 assert.equal(simulate(ds,{...req,changes:[clear]},cfg).scenario.expectedOnTimeQty,80);
});
test('historical reconciliation does not consume future receipts to cover prior shortages',()=>{
 const ds=mini({plan:[{id:'L',date:'2026-12-20',so:'A',fg:'FG1',qty:30}],bom:[{fg:'FG1',rm:'RM1',q:1}],inv:[{rm:'RM1',so:'A',qty:1,date:'2026-12-01'}],actuals:[{date:'2026-12-03',so:'A',fg:'FG1',qty:11}],pos:[{id:'P',so:'A'}],pols:[{id:'PL',po:'P',rm:'RM1',qty:20,promised:'2026-12-10'}],receipts:[{id:'R',line:'PL',gate:'2026-12-10',grn:'2026-12-10',qty:20}],qc:[{receipt:'R',at:'2026-12-10 09:00',passed:20,rejected:0}]});
 const inv=buildInitialInventory(ds,makeCutoff({asOfDate:'2026-12-15',mode:'opening'}));
 assert.equal(inv.reserved.get('A').get('RM1'),20);assert.equal(inv.reconciliation.unmetConsumption,10);
});
test('original plan preserves cancelled quantity; adjusted view is explicit',()=>{
 const ds=mini({plan:[{id:'L1',date:'2026-12-20',so:'A',fg:'FG',qty:10},{id:'L2',date:'2026-12-21',so:'B',fg:'FG',qty:20}],cancelled:['B'],bom:[{fg:'FG',rm:'RM1',q:1}],inv:[{rm:'RM1',qty:100}]});
 assert.equal(runReadiness(prepareContext(ds,req,cfg)).summary.plannedQty,30);
 assert.equal(runReadiness(prepareContext(ds,req,{...cfg,excludeCancelledOrders:true})).summary.plannedQty,10);
});
test('duplicate BOM material entries aggregate; invalid BOM blocks even a hypothetical approval',()=>{
 const plan=[{id:'L',date:'2026-12-20',so:'A',fg:'FG',qty:10}], inv=[{rm:'RM1',qty:12}];
 const ds=mini({plan,inv,bom:[{fg:'FG',rm:'RM1',q:1},{fg:'FG',rm:'RM1',q:2}]});
 assert.equal(runReadiness(prepareContext(ds,req,cfg)).summary.expectedOnTimeQty,4);
 const bad=mini({plan,inv,bom:[{fg:'FG',rm:'RM1',q:0,status:'pending'}]});const ctx=prepareContext(bad,req,cfg);
 assert.equal(runReadiness(ctx).summary.expectedOnTimeQty,0);
 assert.throws(()=>changesToMods(ctx,[{type:'APPROVE_BOM',fgCode:'FG',bomVersion:'1'}],cfg),/valid BOM/);
});
