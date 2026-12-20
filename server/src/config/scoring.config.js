// Every value here is a documented modelling default, not an assignment-supplied constant.
// See submission/01_PARAMETERS.md. Risk thresholds change presentation only.
export const scoringConfig = {
  defaultMonth: '2026-12',
  defaultAsOfDate: '2026-12-15',
  productionReportedThrough: '2026-12-14', // explicit supplied data coverage, not inferred from future rows
  timezone: 'Asia/Kolkata',

  supplierPriorStrength: 5,        // k in (n*p + k*fallback)/(n+k)
  minSupplierObservations: 5,      // distinct PO lines needed before a lane is trusted as the fallback
  minQualityChecks: 5,             // checks needed before a hierarchy level is trusted
  minLagObservations: 20,          // receipts needed before a lane-specific inspection-lag curve is trusted
  overdueFallbackProbability: 0.1, // used only when no historical case remains after conditioning on "still not arrived"
  // 'replenished': common stores parts (screws, labels, manuals... no POs, free stock only) are replenished outside the PO system
  // and never constrain a build. 'snapshot': they are limited to their snapshot level (used for sensitivity checks).
  commonPartsPolicy: 'replenished',
  useExecutionYield: true,         // calibrate material-feasible output by observed on-time yield of completed months
  excludeCancelledOrders: false,    // original plan includes cancelled lines; opt-in adjusted view excludes current cancelled status
  expediteDays: 3,                 // hypothetical: supplier ships an expedited PO this many days after today
  newPoLeadDaysFallback: 14,       // hypothetical lead time for a brand-new PO when a material has no history

  riskThresholds: { highRiskBelow: 50, warningBelow: 80 },

  maxActionCandidates: 50,
  maxScenarioChanges: 20,
};
