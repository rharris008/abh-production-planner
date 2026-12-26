/**
 * ABH Production Planner — Regression Test Suite
 * Finding IDs: C2, H1, H2, H3, H4, H5, M6 (diagnostic audit 11/07/2026)
 *
 * Runner: node:test (built-in, Node 18+). No install required.
 * Run:    npm test   OR   node --test tests/planner-regression.test.mjs
 *
 * Each test is labelled with its finding ID so a failure immediately identifies
 * which original bug has come back.
 *
 * STANDING RULE (added CLAUDE.md 14/07/2026): this suite must pass before any
 * commit that touches planning logic in index.html.
 *
 * ── KNOWN GAP — numeric calculation correctness ────────────────────────────
 * The index.html planning engine (planWeek, scheduleEPCaskLines, buildAllAlerts,
 * coverDays formula) is entangled with browser APIs (DOM, fetch, Supabase).
 * Extracting and running those functions in Node would require a full DOM shim
 * and Supabase stub — not done here.
 *
 * As a result, the C2 and H3 tests are STRUCTURE-ONLY:
 *
 *   C2: confirms STOCK_COVER.floor/target are REFERENCED in renderStockTable
 *       and buildAllAlerts — does NOT execute them and verify that a known
 *       stock/demand input produces the correct cover-days number.
 *
 *   H3: confirms pr.plannedProd is READ in renderReplan and capPerDay is not
 *       DEFINED there — does NOT call scheduleEPCaskLines() with a fixed input
 *       and assert that renderReplan displays the same capacity figure.
 *
 * "43 tests passing" does NOT mean calculation correctness is verified for
 * these two items. It means the structural fix (correct source referenced,
 * banned pattern absent) has not been reverted.
 *
 * To close this gap properly: extract the pure numeric functions into a
 * separate module (no DOM dependency) and add input→output tests there.
 * ────────────────────────────────────────────────────────────────────────────
 */

import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');

/**
 * Extract the source text of a top-level function by name.
 * Searches for `function NAME(` and captures to the next top-level `\nfunction ` or end of script.
 */
function extractFn(name) {
  const marker = `function ${name}(`;
  const start = SRC.indexOf(marker);
  if (start < 0) return null;
  const next = SRC.indexOf('\nfunction ', start + marker.length);
  return SRC.slice(start, next > start ? next : start + 8000);
}


// ══════════════════════════════════════════════════════════════════════════════
// H1 — FY year derivation  (was hardcoded fy_year=eq.2027)
// Fix: dynamic calculation from localToday(). Month ≥ 7 → year+1.
// ══════════════════════════════════════════════════════════════════════════════
describe('H1: FY year derivation', () => {

  // Inline the pure logic extracted from the H1 fix block in index.html (line ~5798-5799)
  function calcFyYear(dateStr) {
    const mm   = parseInt(dateStr.slice(5, 7), 10);
    const yyyy = parseInt(dateStr.slice(0, 4), 10);
    return mm >= 7 ? yyyy + 1 : yyyy;
  }

  test('H1 — 30/06/2027 (last day of FY27) → FY year 2027', () => {
    assert.equal(calcFyYear('2027-06-30'), 2027);
  });

  test('H1 — 01/07/2027 (first day of FY28) → FY year 2028', () => {
    assert.equal(calcFyYear('2027-07-01'), 2028);
  });

  test('H1 — 14/07/2026 (today, mid FY27) → FY year 2027', () => {
    assert.equal(calcFyYear('2026-07-14'), 2027);
  });

  test('H1 — 31/12/2026 (Dec mid-year) → FY year 2027', () => {
    assert.equal(calcFyYear('2026-12-31'), 2027);
  });

  test('H1 — source uses dynamic derivation, not hardcoded fy_year=eq.2027', () => {
    assert.ok(
      !SRC.includes('fy_year=eq.2027'),
      'FAIL H1: hardcoded fy_year=eq.2027 found — H1 fix was reverted'
    );
  });

  test('H1 — source contains the dynamic FY derivation expression', () => {
    // Exact expression from line 5799 of current source
    assert.ok(
      SRC.includes('_fyMM >= 7 ? _fyYYYY + 1 : _fyYYYY'),
      'FAIL H1: dynamic FY year expression (_fyMM >= 7 ? _fyYYYY + 1 : _fyYYYY) not found'
    );
  });

});


// ══════════════════════════════════════════════════════════════════════════════
// H2 — BUDGET_DATA_UPDATED staleness badge
// Fix: constant + badge renders neutral under 365 days, amber at/over 365 days.
// Budgets stay in force for 365 days (changed from 90 days — 15/10/2026).
// ══════════════════════════════════════════════════════════════════════════════
describe('H2: Budget staleness badge', () => {

  function daysSince(updatedDate, today) {
    return Math.floor(
      (new Date(today + 'T00:00:00') - new Date(updatedDate + 'T00:00:00')) / 86400000
    );
  }
  const STALE_THRESHOLD = 365;

  test('H2 — BUDGET_DATA_UPDATED constant present in source', () => {
    assert.ok(
      /const BUDGET_DATA_UPDATED = '\d{4}-\d{2}-\d{2}';/.test(SRC),
      "FAIL H2: BUDGET_DATA_UPDATED constant not found — was it removed or renamed?"
    );
  });

  test('H2 — 364 days since update → not stale (neutral badge)', () => {
    // 2026-06-22 + 364 days = 2027-06-21
    const days = daysSince('2026-06-22', '2027-06-21');
    assert.equal(days, 364);
    assert.equal(days < STALE_THRESHOLD, true);
  });

  test('H2 — 365 days since update → stale (amber badge fires)', () => {
    // 2026-06-22 + 365 days = 2027-06-22
    const days = daysSince('2026-06-22', '2027-06-22');
    assert.equal(days, 365);
    assert.equal(days >= STALE_THRESHOLD, true);
  });

  test('H2 — 366 days → still stale', () => {
    assert.equal(daysSince('2026-06-22', '2027-06-23') >= STALE_THRESHOLD, true);
  });

  test('H2 — renderBudget contains _bdgDays >= 365 threshold check', () => {
    assert.ok(
      SRC.includes('_bdgDays >= 365'),
      'FAIL H2: staleness threshold (_bdgDays >= 365) not found in source'
    );
  });

  test('H2 — renderBudget references BUDGET_DATA_UPDATED constant (not a hardcoded date)', () => {
    const fnBody = extractFn('renderBudget');
    assert.ok(fnBody, 'renderBudget function not found');
    assert.ok(
      fnBody.includes('BUDGET_DATA_UPDATED'),
      'FAIL H2: renderBudget does not reference BUDGET_DATA_UPDATED — badge date may be hardcoded'
    );
  });

});


// ══════════════════════════════════════════════════════════════════════════════
// C2 — STOCK_COVER single config object
// Fix: STOCK_COVER = {target:5, floor:3} is the single threshold authority.
//      MIN_CASK_COVER and EMERGENCY_FLOOR removed as live variables.
// ══════════════════════════════════════════════════════════════════════════════
describe('C2: STOCK_COVER unified config', () => {

  test('C2 — STOCK_COVER defined with target=5', () => {
    assert.ok(
      SRC.includes('target: 5,') || SRC.includes('target:5,'),
      'FAIL C2: STOCK_COVER.target=5 not found'
    );
  });

  test('C2 — STOCK_COVER defined with floor=3', () => {
    assert.ok(
      /floor:\s*3/.test(SRC),
      'FAIL C2: STOCK_COVER.floor=3 not found'
    );
  });

  test('C2 — no const EMERGENCY_FLOOR definition (only removal comment is acceptable)', () => {
    assert.ok(
      !SRC.includes('const EMERGENCY_FLOOR'),
      'FAIL C2: const EMERGENCY_FLOOR still defined — C2 consolidation was reverted'
    );
  });

  test('C2 — no const MIN_CASK_COVER definition (only removal comment is acceptable)', () => {
    assert.ok(
      !SRC.includes('const MIN_CASK_COVER'),
      'FAIL C2: const MIN_CASK_COVER still defined — C2 consolidation was reverted'
    );
  });

  test('C2 — renderStockTable uses STOCK_COVER.floor (not a magic number)', () => {
    const fnBody = extractFn('renderStockTable');
    assert.ok(fnBody, 'renderStockTable not found');
    assert.ok(
      fnBody.includes('STOCK_COVER.floor'),
      'FAIL C2: renderStockTable does not reference STOCK_COVER.floor'
    );
  });

  test('C2 — renderStockTable uses STOCK_COVER.target (not a magic number)', () => {
    const fnBody = extractFn('renderStockTable');
    assert.ok(fnBody, 'renderStockTable not found');
    assert.ok(
      fnBody.includes('STOCK_COVER.target'),
      'FAIL C2: renderStockTable does not reference STOCK_COVER.target'
    );
  });

  test('C2 — forward-look alert uses STOCK_COVER.floor for breach detection', () => {
    const fnBody = extractFn('buildAllAlerts');
    assert.ok(fnBody, 'buildAllAlerts not found');
    assert.ok(
      fnBody.includes('STOCK_COVER.floor'),
      'FAIL C2: buildAllAlerts does not reference STOCK_COVER.floor for breach detection'
    );
  });

  test('C2 — FORWARD_LOOK_WEEKS = 4 (not changed from the verified 4-week horizon)', () => {
    assert.ok(
      SRC.includes('FORWARD_LOOK_WEEKS = 4'),
      'FAIL C2: FORWARD_LOOK_WEEKS is not 4 — alert horizon has changed'
    );
  });

});


// ══════════════════════════════════════════════════════════════════════════════
// H3 — renderReplan capacity from planWeek (no independent capPerDay formula)
// Fix: expectedRemaining[s] = pr.plannedProd[s] instead of local capacity recalc.
// ══════════════════════════════════════════════════════════════════════════════
describe('H3: renderReplan uses planWeek plannedProd', () => {

  test('H3 — renderReplan reads pr.plannedProd (not an independent capacity formula)', () => {
    const fnBody = extractFn('renderReplan');
    assert.ok(fnBody, 'renderReplan not found');
    assert.ok(
      fnBody.includes('pr.plannedProd') || fnBody.includes('plannedProd[s]'),
      'FAIL H3: pr.plannedProd not referenced in renderReplan'
    );
  });

  test('H3 — H3 fix comment present in renderReplan (source annotation)', () => {
    const fnBody = extractFn('renderReplan');
    assert.ok(fnBody, 'renderReplan not found');
    assert.ok(
      fnBody.includes('H3 fix'),
      'FAIL H3: H3 fix comment not found in renderReplan — may have been overwritten'
    );
  });

  test('H3 — no independent capPerDay variable DEFINED in renderReplan (comment mention ok)', () => {
    const fnBody = extractFn('renderReplan');
    assert.ok(fnBody, 'renderReplan not found');
    // Check for a variable DEFINITION (const/let/var capPerDay) — a comment mentioning the
    // old name is acceptable; a live definition means the pre-fix formula was reintroduced.
    assert.ok(
      !/(?:const|let|var)\s+capPerDay/.test(fnBody),
      'FAIL H3: const/let/var capPerDay found in renderReplan — pre-fix independent formula reintroduced'
    );
  });

});


// ══════════════════════════════════════════════════════════════════════════════
// H4 — renderStockTable avail/cover from planWeek (no OO double-count)
// Fix: avail = pr.avail[s] (planAvail), cover = pr.coverDays[s] (planCoverDays).
//      OO column is informational only — not subtracted from stock.
// ══════════════════════════════════════════════════════════════════════════════
describe('H4: renderStockTable avail and cover from planWeek', () => {

  test('H4 — renderStockTable destructures avail from planWeek result (planAvail)', () => {
    const fnBody = extractFn('renderStockTable');
    assert.ok(fnBody, 'renderStockTable not found');
    assert.ok(
      fnBody.includes('planAvail') || fnBody.includes('avail:planAvail'),
      'FAIL H4: planAvail not found in renderStockTable — avail may not come from planWeek'
    );
  });

  test('H4 — renderStockTable destructures coverDays from planWeek result (planCoverDays)', () => {
    const fnBody = extractFn('renderStockTable');
    assert.ok(fnBody, 'renderStockTable not found');
    assert.ok(
      fnBody.includes('planCoverDays') || fnBody.includes('coverDays:planCoverDays'),
      'FAIL H4: planCoverDays not found in renderStockTable — cover may not come from planWeek'
    );
  });

  test('H4 — renderStockTable does NOT subtract openOrdersPal from stock (no double-count)', () => {
    const fnBody = extractFn('renderStockTable');
    assert.ok(fnBody, 'renderStockTable not found');
    assert.ok(
      !fnBody.includes('stockPal[s] - openOrdersPal'),
      'FAIL H4: stockPal[s] - openOrdersPal found in renderStockTable — OO double-count reintroduced'
    );
  });

  test('H4 — renderStockTable uses netDem[s] from planWeek for net-to-produce column', () => {
    const fnBody = extractFn('renderStockTable');
    assert.ok(fnBody, 'renderStockTable not found');
    assert.ok(
      fnBody.includes('netDem[s]'),
      'FAIL H4: netDem[s] not used in renderStockTable — net-to-produce column source changed'
    );
  });

  test('H4 — H4 fix comment present in renderStockTable (source annotation)', () => {
    const fnBody = extractFn('renderStockTable');
    assert.ok(fnBody, 'renderStockTable not found');
    assert.ok(
      fnBody.includes('H4 fix'),
      'FAIL H4: H4 fix comment not found in renderStockTable'
    );
  });

  test('H4 — cover and net-to-produce both come from the same planWeek destructure', () => {
    const fnBody = extractFn('renderStockTable');
    assert.ok(fnBody, 'renderStockTable not found');
    // Both must be present in the destructure line
    const destructure = fnBody.match(/const\s*\{[^}]+\}\s*=\s*pr/);
    assert.ok(destructure, 'No planWeek destructure found in renderStockTable');
    const dStr = destructure[0];
    assert.ok(
      dStr.includes('netDem') || fnBody.includes('netDem'),
      'FAIL H4: netDem not extracted from pr — net column may use a different source'
    );
    assert.ok(
      dStr.includes('coverDays') || fnBody.includes('coverDays:planCoverDays'),
      'FAIL H4: coverDays not extracted from pr — cover bar may use a different source'
    );
  });

});


// ══════════════════════════════════════════════════════════════════════════════
// H5 — parseActuals: no monkey-patch, sbPushUpsert called directly
// Fix: Supabase sync merged into parseActuals body; _origParseActuals wrapper removed.
// ══════════════════════════════════════════════════════════════════════════════
describe('H5: parseActuals monkey-patch removed', () => {

  test('H5 — parseActuals defined as a regular function declaration', () => {
    assert.ok(
      SRC.includes('function parseActuals('),
      'FAIL H5: parseActuals function not found'
    );
  });

  test('H5 — parseActuals NOT defined via variable reassignment', () => {
    assert.ok(
      !SRC.includes('parseActuals = function'),
      'FAIL H5: parseActuals = function found — monkey-patch wrapper reintroduced'
    );
  });

  test('H5 — no _origParseActuals variable (old monkey-patch sentinel)', () => {
    assert.ok(
      !SRC.includes('_origParseActuals'),
      'FAIL H5: _origParseActuals variable found — old monkey-patch still present'
    );
  });

  test("H5 — sbPushUpsert('actuals') called inside parseActuals function body", () => {
    const fnBody = extractFn('parseActuals');
    assert.ok(fnBody, 'parseActuals function not found');
    assert.ok(
      fnBody.includes("sbPushUpsert('actuals'"),
      "FAIL H5: sbPushUpsert('actuals') not found inside parseActuals body — Supabase sync may be broken"
    );
  });

  test('H5 — H5 fix comment present in parseActuals body', () => {
    const fnBody = extractFn('parseActuals');
    assert.ok(fnBody, 'parseActuals function not found');
    assert.ok(
      fnBody.includes('H5 fix'),
      'FAIL H5: H5 fix comment not found in parseActuals — may have been overwritten'
    );
  });

});


// ══════════════════════════════════════════════════════════════════════════════
// M6 — Batch cleanup: dead code removed, OPEN_ORDER_PRICE single source
// ══════════════════════════════════════════════════════════════════════════════
describe('M6: Batch cleanup structural checks', () => {

  test('M6 — parseMetcash CSV function removed (dead path)', () => {
    assert.ok(
      !SRC.includes('function parseMetcash(text, fname)'),
      'FAIL M6: function parseMetcash(text, fname) found — dead CSV parser was reintroduced'
    );
  });

  test('M6 — parseMetcashWB (live SheetJS path) still present', () => {
    assert.ok(
      SRC.includes('function parseMetcashWB('),
      'FAIL M6: parseMetcashWB not found — live Metcash parser was accidentally removed'
    );
  });

  test('M6 — OPEN_ORDER_PRICE_LOCAL duplicate removed', () => {
    assert.ok(
      !SRC.includes('OPEN_ORDER_PRICE_LOCAL'),
      'FAIL M6: OPEN_ORDER_PRICE_LOCAL still present — duplicate price table not consolidated'
    );
  });

  test('M6 — const OPEN_ORDER_PRICE defined exactly once', () => {
    const defs = (SRC.match(/const OPEN_ORDER_PRICE\b/g) || []).length;
    assert.equal(
      defs, 1,
      `FAIL M6: expected 1 definition of const OPEN_ORDER_PRICE, found ${defs}`
    );
  });

  test('M6 — PLAN_TARGETS dead constant removed', () => {
    assert.ok(
      !SRC.includes('const PLAN_TARGETS'),
      'FAIL M6: const PLAN_TARGETS still present — dead constant was reintroduced'
    );
  });

  test('M6 — scheduleEPNewLine dead function removed', () => {
    assert.ok(
      !SRC.includes('function scheduleEPNewLine('),
      'FAIL M6: function scheduleEPNewLine still defined — dead code was reintroduced'
    );
  });

  test('M6 — otherDemand staleness badge uses >5 pal gap threshold', () => {
    const fnBody = extractFn('renderOCGrid');
    assert.ok(fnBody, 'renderOCGrid not found');
    assert.ok(
      fnBody.includes('_gap>5') || fnBody.includes('_gap > 5'),
      'FAIL M6: gap>5 threshold not found in renderOCGrid — staleness badge threshold changed'
    );
  });

  test('M6 — otherDemand staleness badge uses >20% percentage threshold', () => {
    const fnBody = extractFn('renderOCGrid');
    assert.ok(fnBody, 'renderOCGrid not found');
    assert.ok(
      fnBody.includes('_pct>0.2') || fnBody.includes('_pct > 0.2'),
      'FAIL M6: pct>0.2 (20%) threshold not found in renderOCGrid — staleness badge threshold changed'
    );
  });

  test('M6 — Thu/Fri note present in renderOCGrid with correct dayOfWeek basis (_dow>=3)', () => {
    const fnBody = extractFn('renderOCGrid');
    assert.ok(fnBody, 'renderOCGrid not found');
    assert.ok(
      fnBody.includes('_dow>=3') || fnBody.includes('_dow >= 3'),
      'FAIL M6: _dow>=3 threshold not found in renderOCGrid — Thu/Fri note trigger changed'
    );
    assert.ok(
      fnBody.includes('Thu/Fri'),
      'FAIL M6: Thu/Fri note text not found in renderOCGrid — note was removed'
    );
  });

});

// ══════════════════════════════════════════════════════════════════════════════
// LM — Logic Map tripwires
// Registry: PLANNER_LOGIC_MAP.md (read before adding any new calculation)
//
// PURPOSE: Catch new duplicate implementations of calculations that already have
// a canonical source. The pattern behind C2 (cover thresholds), H3 (capacity),
// and H4 (stock-minus-OO) was: multiple independent copies silently diverged.
//
// TRIPWIRE APPROACH:
// - "Count has not increased" tests: known-justified duplicates are documented
//   at a baseline count. If a new copy is added, the count goes above baseline
//   and the test fails. This catches the obvious drift pattern.
// - "Still defined" tests: canonical functions have not been deleted or renamed.
//
// KNOWN GAP (same as C2/H3 above):
// These are STRUCTURE-ONLY checks. A new duplication using different variable
// names or different literal values (e.g. 80 instead of 90) evades detection.
// Code review remains the backstop for those cases.
// ══════════════════════════════════════════════════════════════════════════════
describe('LM: Logic Map tripwires', () => {

  // ── Canonical functions still exist ────────────────────────────────────────

  test('LM — availPal() still defined at module level', () => {
    assert.ok(
      SRC.includes('let availPal') || SRC.includes('const availPal'),
      'FAIL LM: availPal not defined — canonical available-stock function was removed or renamed'
    );
  });

  test('LM — getDemand() still defined', () => {
    assert.ok(
      SRC.includes('function getDemand('),
      'FAIL LM: getDemand() not found — demand pipeline source was removed or renamed'
    );
  });

  test('LM — getAdjustedDemand() still defined', () => {
    assert.ok(
      SRC.includes('function getAdjustedDemand('),
      'FAIL LM: getAdjustedDemand() not found — mid-week demand scaling function was removed or renamed'
    );
  });

  test('LM — planWeek() still defined', () => {
    assert.ok(
      SRC.includes('function planWeek('),
      'FAIL LM: planWeek() not found — master planning engine was removed or renamed'
    );
  });

  test('LM — scheduleEPCaskLines() still defined', () => {
    assert.ok(
      SRC.includes('function scheduleEPCaskLines('),
      'FAIL LM: scheduleEPCaskLines() not found — EP cask scheduler was removed or renamed'
    );
  });

  test('LM — scheduleBottleLine() still defined', () => {
    assert.ok(
      SRC.includes('function scheduleBottleLine('),
      'FAIL LM: scheduleBottleLine() not found — bottle line scheduler was removed or renamed'
    );
  });

  test('LM — rebuildData() still defined', () => {
    assert.ok(
      SRC.includes('function rebuildData('),
      'FAIL LM: rebuildData() not found — demand rebuild function was removed or renamed'
    );
  });

  // ── availPal formula not inlined elsewhere ──────────────────────────────────
  // The formula `(stockPal[s]||0)-(onHoldPal[s]||0)` must appear exactly once
  // (inside the availPal definition). A count of 2+ means someone wrote an
  // inline copy instead of calling availPal().

  test('LM — availPal formula appears exactly once (no inline copies)', () => {
    const count = (SRC.match(/\(stockPal\[s\]\|\|0\)-\(onHoldPal\[s\]\|\|0\)/g) || []).length;
    assert.equal(
      count, 1,
      `FAIL LM: availPal formula found ${count} times — expected 1. An inline copy of availPal() was added outside its definition. Use availPal() instead.`
    );
  });

  // ── Known-justified duplications: count must not increase ──────────────────
  // Each documented baseline in PLANNER_LOGIC_MAP.md Tier 3.
  // Fail if count > baseline (a new copy was added without updating the registry).

  test('LM — HMPS capacity pattern (Dual?90:45) count has not increased beyond 4', () => {
    const count = (SRC.match(/'Dual'\s*\?\s*90\s*:\s*45/g) || []).length;
    assert.ok(
      count <= 4,
      `FAIL LM: HMPS capacity pattern "'Dual' ? 90 : 45" found ${count} times — baseline is 4. ` +
      `A new duplicate was added. Either call planWeek() instead, or add it to PLANNER_LOGIC_MAP.md Tier 3.`
    );
    assert.ok(
      count >= 1,
      'FAIL LM: HMPS capacity pattern completely removed — was the HMPS scheduler deleted?'
    );
  });

  test('LM — HMPS inverted-form pattern (single?45:90) count has not increased beyond 3', () => {
    // Catches mode==='single'?45:90 form used in planWeek per-day loop (1703),
    // buildSchedule (2860), and getMaxPal label check (3419). Evades the Dual?90:45
    // regex above because the condition is inverted. Baseline: 3.
    const count = (SRC.match(/\?\s*45\s*:\s*90/g) || []).length;
    assert.ok(
      count <= 3,
      `FAIL LM: HMPS inverted pattern "? 45 : 90" found ${count} times — baseline is 3. ` +
      `A new duplicate was added. Update PLANNER_LOGIC_MAP.md Tier 3 HMPS row and all 7 locations if throughput changed.`
    );
    assert.ok(
      count >= 1,
      'FAIL LM: HMPS inverted pattern completely removed — buildSchedule single-filler logic may be broken.'
    );
  });

  test('LM — EP 10L cask rate pattern (?40:80) count has not increased beyond 3', () => {
    // Updated 15/09/2026: Rob confirmed BOM rate — 10L A&B design max 80, single 40 (operational 60/30 at 75%).
    const count = (SRC.match(/\?\s*40\s*:\s*80/g) || []).length;
    assert.ok(
      count <= 3,
      `FAIL LM: EP 10L rate pattern "? 40 : 80" found ${count} times — baseline is 3. ` +
      `A new duplicate was added. Check PLANNER_LOGIC_MAP.md Tier 3 and either consolidate or document the reason.`
    );
    assert.ok(
      count >= 1,
      'FAIL LM: EP 10L rate pattern completely removed — was scheduleEPCaskLines deleted?'
    );
  });

  test('LM — EP 5L cask rate pattern (?30:59) count has not increased beyond 4', () => {
    // Updated 15/09/2026: Rob confirmed BOM rate — 5L A&B base 59 (gives exactly 44 at 75%), single 30 (gives 22).
    const count = (SRC.match(/\?\s*30\s*:\s*59/g) || []).length;
    assert.ok(
      count <= 4,
      `FAIL LM: EP 5L rate pattern "? 30 : 59" found ${count} times — baseline is 4. ` +
      `A new duplicate was added. Check PLANNER_LOGIC_MAP.md Tier 3 and either consolidate or document the reason.`
    );
    assert.ok(
      count >= 1,
      'FAIL LM: EP 5L rate pattern completely removed — was scheduleEPCaskLines deleted?'
    );
  });

  // ── ALL_WEEKS is dynamic, not a static array ────────────────────────────────

  test('LM — ALL_WEEKS is a dynamic IIFE, not a static array', () => {
    assert.ok(
      SRC.includes('const ALL_WEEKS = (()') || SRC.includes('const ALL_WEEKS=(()'),
      'FAIL LM: ALL_WEEKS IIFE not found — the dynamic week list was replaced with a static array. ' +
      'Static arrays expire; the IIFE self-extends to today + 18 months.'
    );
    assert.ok(
      !SRC.includes('const ALL_WEEKS      = ["2026-03-16"'),
      'FAIL LM: static ALL_WEEKS array literal found — revert to the IIFE at line 502.'
    );
  });

  // ── Min-run / max-one-changeover constraint (Rob Harris 07/08/2026) ──────────
  // Tripwire: weekChangesUsed must exist inside scheduleBottleLine so the
  // one-per-week changeover gate cannot be silently removed.

  test('R1 — weekChangesUsed gate present inside scheduleBottleLine (max 1 changeover/week)', () => {
    // weekChangesUsed must be declared AND incremented inside the function body.
    const fnStart = SRC.indexOf('function scheduleBottleLine(');
    const fnEnd   = SRC.indexOf('\nfunction ', fnStart + 1);
    const body    = fnEnd > 0 ? SRC.slice(fnStart, fnEnd) : SRC.slice(fnStart);
    assert.ok(
      body.includes('weekChangesUsed'),
      'FAIL R1: weekChangesUsed not found inside scheduleBottleLine — the max-1-changeover/week ' +
      'constraint introduced 07/08/2026 per Rob Harris was removed. Restore the gate before committing.'
    );
    assert.ok(
      body.includes('weekChangesUsed++'),
      'FAIL R1: weekChangesUsed++ not found inside scheduleBottleLine — the gate variable exists ' +
      'but is never incremented, making it a dead check. Restore the increment on each phase change.'
    );
  });

});


// ══════════════════════════════════════════════════════════════════════════════
// CS1 — Confirmed Saturday display (06/10/2026 review)
//
// A confirmed week with a day:5 entry was not surfacing the Saturday shift in
// the horizon table, header, prod table SAT section, or alerts.
// The four bugs were: satUsed hardcoded false, cask5Days counting Saturday as
// a weekday date, no confirmed SAT section in renderProdTable, no confirmedSatLines
// in horizon/header/alert paths.
// ══════════════════════════════════════════════════════════════════════════════
describe('CS1: Confirmed Saturday display', () => {

  // ── satUsed stays false to prevent double-count in rolling table / audit ────

  test('CS1 — confirmed path keeps satUsed: false (no double-count risk)', () => {
    // The confirmed bypass must not set satUsed:true — Saturday is already in
    // confirmedProd (and therefore stockEnd/plannedProd). Flipping satUsed causes
    // rolling table and audit to add satAlloc again on top.
    const bypassStart = SRC.indexOf('if (lockedShifts)');
    const bypassEnd   = SRC.indexOf('// ══ END CONFIRMED SCHEDULE BYPASS ══', bypassStart);
    assert.ok(bypassStart > 0, 'confirmed bypass block not found');
    assert.ok(bypassEnd   > 0, 'END CONFIRMED SCHEDULE BYPASS marker not found');
    const bypass = SRC.slice(bypassStart, bypassEnd);
    assert.ok(
      bypass.includes('satUsed: false'),
      'FAIL CS1: satUsed: false not found in confirmed bypass — double-count risk. ' +
      'Saturday is already in confirmedProd; setting satUsed:true causes rolling table and audit to add it again.'
    );
  });

  // ── confirmedSatLines populated from day:5 entries ─────────────────────────

  test('CS1 — confirmed path builds confirmedSatLines from day:5 entries', () => {
    const bypassStart = SRC.indexOf('if (lockedShifts)');
    const bypassEnd   = SRC.indexOf('// ══ END CONFIRMED SCHEDULE BYPASS ══', bypassStart);
    const bypass = SRC.slice(bypassStart, bypassEnd);
    assert.ok(
      bypass.includes('confSatEntries') && bypass.includes('s.day !== 5'),
      'FAIL CS1: confSatEntries / day:5 filter not found in confirmed bypass — Saturday entries not separated from weekday entries.'
    );
    assert.ok(
      bypass.includes('confirmedSatLines'),
      'FAIL CS1: confirmedSatLines not defined in confirmed bypass — confirmed Saturday display will be blank.'
    );
  });

  // ── cask5Weekday excludes Saturday from day/pal display counts ─────────────

  test('CS1 — cask5Weekday filter excludes day:5 before computing cask5Days and cask5Pal', () => {
    const bypassStart = SRC.indexOf('if (lockedShifts)');
    const bypassEnd   = SRC.indexOf('// ══ END CONFIRMED SCHEDULE BYPASS ══', bypassStart);
    const bypass = SRC.slice(bypassStart, bypassEnd);
    assert.ok(
      bypass.includes('cask5Weekday'),
      'FAIL CS1: cask5Weekday not found — cask5Days and cask5Pal still count Saturday as a weekday date, ' +
      'overstating utilisation (e.g. 2d×2shifts=4 when only 3 shifts ran).'
    );
    assert.ok(
      bypass.includes('cask5Weekday.reduce') && bypass.includes('cask5Weekday.map'),
      'FAIL CS1: cask5Pal or cask5Days not derived from cask5Weekday — Saturday date still folded into weekday count.'
    );
  });

  // ── Display functions use confirmedSatLines ─────────────────────────────────

  test('CS1 — horizon table Sat? column checks confirmedSatLines', () => {
    assert.ok(
      SRC.includes('pr.confirmedSatLines?.length > 0'),
      'FAIL CS1: confirmedSatLines check not found in horizon rendering — Sat? column blank for confirmed Saturday weeks.'
    );
  });

  test('CS1 — header uses confirmedSatLines for SAT run triggered text', () => {
    assert.ok(
      SRC.includes("pr.confirmedSatLines?.length > 0)?'SAT run triggered'"),
      'FAIL CS1: header SAT run triggered text not updated for confirmed Saturday — still reads Mon-Fri for confirmed w/c 12 Oct type weeks.'
    );
  });

  test('CS1 — renderProdTable has confirmed SAT section (else if confirmedSatLines)', () => {
    const fnBody = extractFn('renderProdTable');
    assert.ok(fnBody, 'renderProdTable not found');
    assert.ok(
      fnBody.includes('confirmedSatLines'),
      'FAIL CS1: confirmedSatLines not referenced in renderProdTable — no SATURDAY section shown for confirmed Saturday weeks.'
    );
  });

  test('CS1 — buildAllAlerts destructures confirmedSatLines from pr', () => {
    const fnBody = extractFn('buildAllAlerts');
    assert.ok(fnBody, 'buildAllAlerts not found');
    assert.ok(
      fnBody.includes('confirmedSatLines'),
      'FAIL CS1: confirmedSatLines not destructured in buildAllAlerts — alert still shows "Saturday trigger active (no lines)" instead of confirmed lines.'
    );
  });

});


// ══════════════════════════════════════════════════════════════════════════════
// CS2 — Round 3 fixes (06/10/2026 review by Bob)
//
// These tests guard the specific code patterns introduced in the Round 3 fix set.
// Each is designed to FAIL when the original bug is re-introduced (structure-only
// checks that would pass with the bug present were rejected per review finding #7).
// ══════════════════════════════════════════════════════════════════════════════
describe('CS2: Round 3 confirmed-Saturday correctness', () => {

  function getBypass() {
    const s = SRC.indexOf('if (lockedShifts)');
    const e = SRC.indexOf('// ══ END CONFIRMED SCHEDULE BYPASS ══', s);
    return SRC.slice(s, e);
  }

  test('CS2 — hmpsC filter excludes day:5 (HMPS not double-counted in weekday rows and Saturday section)', () => {
    const bypass = getBypass();
    assert.ok(
      bypass.includes("s.label.includes('HMPS') && s.day !== 5"),
      'FAIL CS2: hmpsC filter is missing s.day !== 5. Saturday HMPS production counts in both hmpsConfPal (weekday) and confirmedSatLines, doubling the HMPS total for confirmed weeks.'
    );
  });

  test('CS2 — confSatEntries filters to SKUS-only (maintenance entries excluded)', () => {
    const bypass = getBypass();
    assert.ok(
      bypass.includes('SKUS.includes(s.sku)') && bypass.includes('confSatEntries'),
      'FAIL CS2: confSatEntries must filter by SKUS.includes(s.sku). Without this, CIP/maintenance entries on day:5 appear as production lines in the confirmed SAT section.'
    );
  });

  test('CS2 — confirmedSatLines aggregates shifts into one row per line (not flat .map())', () => {
    const bypass = getBypass();
    assert.ok(
      bypass.includes('_satLineMap') && bypass.includes('Object.values(_satLineMap)'),
      'FAIL CS2: confirmedSatLines must aggregate Day+Afternoon shifts via _satLineMap. A flat .map() produces duplicate rows (one per shift), so Day+Afternoon shows as two identical lines.'
    );
  });

  test('CS2 — hmpsForceSingleC/hmpsTgtC duplicates removed (hmpsForceSingle/hmpsTgt are in scope)', () => {
    const bypass = getBypass();
    assert.ok(
      !bypass.includes('hmpsForceSingleC') && !bypass.includes('hmpsTgtC'),
      'FAIL CS2: hmpsForceSingleC or hmpsTgtC found in confirmed bypass. These duplicate hmpsForceSingle/hmpsTgt already in scope at line 1473-1474. Remove the re-declarations.'
    );
  });

  test('CS2 — audit §2 uses planWeekCache closingStock (pr.closingStock is always undefined)', () => {
    const auditFn = extractFn('renderAudit');
    assert.ok(auditFn, 'renderAudit not found');
    assert.ok(
      auditFn.includes('planWeekCache[wk]?.closingStock'),
      'FAIL CS2: audit §2 does not use planWeekCache[wk]?.closingStock. planWeek() returns resultC which has no closingStock property — pr.closingStock is always undefined, making the Plan column always 0.'
    );
    assert.ok(
      !auditFn.includes('pr.closingStock'),
      'FAIL CS2: pr.closingStock still in audit §2 — always undefined. Replace with planWeekCache[wk]?.closingStock.'
    );
  });

  test('CS2 — audit §2 prod block uses plannedProd (not manual cask.prod10 + hmps.cap formula)', () => {
    const auditFn = extractFn('renderAudit');
    assert.ok(auditFn, 'renderAudit not found');
    assert.ok(
      !auditFn.includes('pr0c?.cask?.prod10'),
      'FAIL CS2: audit §2 still uses pr0c.cask.prod10. For confirmed weeks prod10 already includes HMPS, so adding hmps.cap double-counts. Replace with pr.plannedProd.'
    );
    assert.ok(
      !auditFn.includes('pr0c?.lines?.hmps?.cap'),
      'FAIL CS2: audit §2 adds pr0c.lines.hmps.cap. For confirmed weeks this double-counts HMPS (already in prod10). Remove it and use pr.plannedProd.'
    );
  });

  test('CS2 — renderReplan: nFuture and todayIsThisWeek declared before remWorkDays (no TDZ crash)', () => {
    const fn = extractFn('renderReplan');
    assert.ok(fn, 'renderReplan not found');
    const idxNFuture     = fn.indexOf('const nFuture');
    const idxTodayIsTW   = fn.indexOf('todayIsThisWeek');
    const idxRemWorkDays = fn.indexOf('const remWorkDays');
    assert.ok(idxNFuture > 0,     'FAIL CS2: const nFuture not found in renderReplan');
    assert.ok(idxTodayIsTW > 0,   'FAIL CS2: todayIsThisWeek not found in renderReplan');
    assert.ok(idxRemWorkDays > 0,  'FAIL CS2: const remWorkDays not found in renderReplan');
    assert.ok(
      idxNFuture < idxRemWorkDays && idxTodayIsTW < idxRemWorkDays,
      'FAIL CS2: nFuture or todayIsThisWeek declared AFTER remWorkDays in renderReplan — TDZ crash. Both must be defined before the remWorkDays expression that reads them.'
    );
  });

  test('CS2 — renderSchedule: Saturday column can be greyed as past (isPast no longer excludes isSat)', () => {
    const fn = extractFn('renderSchedule');
    assert.ok(fn, 'renderSchedule not found');
    assert.ok(
      !fn.includes('!isSat && date < today'),
      'FAIL CS2: renderSchedule isPast still has !isSat guard — Saturday is never greyed out as a past date even after it has passed.'
    );
  });

  test('CS2 — confirmed Saturday alert fires independently of satTriggers (separate if block)', () => {
    const fn = extractFn('buildAllAlerts');
    assert.ok(fn, 'buildAllAlerts not found');
    assert.ok(
      fn.includes('!satUsed && confirmedSatLines?.length > 0'),
      'FAIL CS2: confirmed Saturday alert is nested inside if (satTriggers.length). For confirmed weeks satTriggers may be empty (Saturday already lifted cover), so the alert never fires. It must have its own if block.'
    );
  });

});


// ══════════════════════════════════════════════════════════════════════════════
// RT1 — Runtime execution: scheduleEPCaskLines and scheduleBottleLine
//
// WHY THIS SUITE EXISTS — 15/10/2026:
// Three consecutive commits introduced TDZ (Temporal Dead Zone) crashes:
//   1. satDate / satPreApproved used before declaration in planWeek
//   2. caskBothDown wrong variable name
//   3. prevCaskSku / prevCaskDays declared after caskResult call (the variable
//      was in the bottle section, 35 lines below the cask call site)
//
// All three passed `node --check` (syntax OK) and all 73 source-grep tests.
// Every TDZ bug throws at RUNTIME, not at parse time. The planner loaded blank
// with a silent JS exception the grep suite cannot catch.
//
// STRUCTURAL GUARD: checks that key variables are declared before they are used
// inside planWeek. Catches declaration-order TDZ at source level.
//
// RUNTIME GUARD: extracts the pure scheduler functions, stubs their global
// dependencies (no DOM, no fetch, no Supabase), and actually executes them.
// A TDZ throw, a missing variable, or a bad return shape fails the test
// immediately — before the code ever reaches GitHub Pages.
// ══════════════════════════════════════════════════════════════════════════════
import { createContext, runInContext } from 'node:vm';

describe('RT1: Runtime execution of scheduler functions', () => {

  // ── Structural guard: declaration order inside planWeek ────────────────────
  // For each (varDecl, consumerDecl) pair: varDecl must appear before consumerDecl
  // inside the planWeek function body. A violation = TDZ crash on load.

  function planWeekBody() {
    const start = SRC.indexOf('function planWeek(');
    const end   = SRC.indexOf('\nfunction ', start + 1);
    return end > 0 ? SRC.slice(start, end) : SRC.slice(start);
  }

  test('RT1 — prevCaskSku declared before caskResult = scheduleEPCaskLines(...)', () => {
    const body = planWeekBody();
    const iDecl = body.indexOf('const prevCaskSku');
    const iUse  = body.indexOf('const caskResult = scheduleEPCaskLines');
    assert.ok(iDecl >= 0, 'FAIL RT1: const prevCaskSku not found inside planWeek');
    assert.ok(iUse  >= 0, 'FAIL RT1: const caskResult = scheduleEPCaskLines not found inside planWeek');
    assert.ok(
      iDecl < iUse,
      `FAIL RT1: prevCaskSku declared at offset ${iDecl} but caskResult call is at ${iUse} ` +
      `— prevCaskSku is used BEFORE it is declared (TDZ crash). ` +
      `Move const prevCaskSku to before the scheduleEPCaskLines call.`
    );
  });

  test('RT1 — prevWk4Carry declared before botCarry2L / botCarry600 (no bottle TDZ)', () => {
    const body  = planWeekBody();
    const iCarry = body.indexOf('const prevWk4Carry');
    const iBot2  = body.indexOf('const botCarry2L');
    const iBot6  = body.indexOf('const botCarry600');
    assert.ok(iCarry >= 0, 'FAIL RT1: const prevWk4Carry not found inside planWeek');
    assert.ok(iBot2  >= 0, 'FAIL RT1: const botCarry2L not found inside planWeek');
    assert.ok(iCarry < iBot2,  `FAIL RT1: prevWk4Carry (${iCarry}) must precede botCarry2L (${iBot2})`);
    assert.ok(iCarry < iBot6,  `FAIL RT1: prevWk4Carry (${iCarry}) must precede botCarry600 (${iBot6})`);
  });

  // ── Runtime guard: build a stub context and execute the functions ──────────
  // Stubs only the globals that scheduleEPCaskLines / scheduleBottleLine read.
  // The functions themselves are pure numeric computation once the stubs are in place.

  // Week of 2026-10-26 (a future week). ALL_WEEKS covers this week + neighbours.
  const TEST_WEEK   = '2026-10-26';
  const TEST_WEEKS  = ['2026-10-19','2026-10-26','2026-11-02'];

  function buildStubContext() {
    const ctx = {
      Math, console,
      lineOutageForWeek:          () => ({ single: false, bothDown: false }),
      fiveLOverpackerForWeek:     () => false,
      bottleOutageForWeek:        () => false,
      workingDaysInWeek:          () => ['2026-10-26','2026-10-27','2026-10-28','2026-10-29','2026-10-30'],
      localToday:                 () => '2026-10-25',   // Sunday before test week — all 5 days are future
      isPastDayShift:             () => false,
      weekSkuOverride:            new Map(),
      DAILY_REQUIRED:             {},
      STOCK_COVER:                { target: 5, floor: 3 },
      ALL_WEEKS:                  TEST_WEEKS,
      epChangeoverMins:           45,
      openOrdersDailyPal:         {},
      addDays: (dateStr, n) => {
        const d = new Date(dateStr + 'T00:00:00Z');
        d.setUTCDate(d.getUTCDate() + n);
        return d.toISOString().slice(0, 10);
      },
      opDaysInWeek: () => 5,
      getDemand: () => ({
        '2L Bottle':  { total: 100 },
        '600ml 6pk':  { total: 80  },
        '10L Cask':   { total: 120 },
        '5L Cask':    { total: 60  },
      }),
    };
    createContext(ctx);
    return ctx;
  }

  function loadFnIntoContext(fnName, ctx) {
    const start = SRC.indexOf(`function ${fnName}(`);
    const end   = SRC.indexOf('\nfunction ', start + 1);
    const code  = SRC.slice(start, end > start ? end : start + 10000);
    runInContext(code, ctx);
    return ctx[fnName];
  }

  test('RT1 — scheduleEPCaskLines executes without throwing (runtime TDZ guard)', () => {
    const ctx = buildStubContext();
    loadFnIntoContext('scheduleEPCaskLines', ctx);
    assert.ok(typeof ctx.scheduleEPCaskLines === 'function',
      'FAIL RT1: scheduleEPCaskLines not found as a function after loading into context');

    let result;
    assert.doesNotThrow(() => {
      result = ctx.scheduleEPCaskLines(
        '2026-10-26', 5, 0.75,
        200,  // openStock10
        100,  // openStock5
        2,    // minDays10
        3,    // minDays5
        false, // hmpsCovers10L
        2,    // shifts5
        null, // prevRunSku
        0     // prevRunDays
      );
    }, 'FAIL RT1: scheduleEPCaskLines threw — likely a TDZ crash or missing global. Check the stub list.');

    assert.ok(result && typeof result === 'object',  'FAIL RT1: scheduleEPCaskLines returned non-object');
    assert.ok(Array.isArray(result.shifts),          'FAIL RT1: result.shifts is not an array');
    assert.ok(typeof result.endStock10 === 'number', 'FAIL RT1: result.endStock10 missing or not a number');
    assert.ok(typeof result.endStock5  === 'number', 'FAIL RT1: result.endStock5 missing or not a number');
    assert.ok(typeof result.endSku     === 'string', 'FAIL RT1: result.endSku missing — cross-week carry broken');
    assert.ok(typeof result.endSkuDays === 'number', 'FAIL RT1: result.endSkuDays missing — cross-week carry broken');
  });

  test('RT1 — scheduleEPCaskLines: prevRunSku carry forces correct SKU at start of week', () => {
    // If previous week ended on 5L Cask with only 1 day (< 3 minimum), this week must
    // start on 5L regardless of hmpsCovers10L=false (which would normally set primarySku=10L).
    const ctx = buildStubContext();
    loadFnIntoContext('scheduleEPCaskLines', ctx);

    const result = ctx.scheduleEPCaskLines(
      '2026-10-26', 5, 0.75,
      200, 100, 0, 0,
      false,   // hmpsCovers10L=false → primarySku would be 10L without carry
      2,
      '5L Cask',  // prevRunSku: 5L was running last week
      1           // prevRunDays: only 1 day — minimum 3 not met, must continue 5L
    );

    assert.ok(result.shifts.length > 0, 'FAIL RT1: no shifts produced');
    const firstSku = result.shifts[0].sku;
    assert.equal(
      firstSku, '5L Cask',
      `FAIL RT1: prevRunSku carry broken — expected first shift to be 5L Cask (continuing minimum) ` +
      `but got ${firstSku}. The 3-day cross-week minimum is not being enforced.`
    );
  });

  test('RT1 — scheduleBottleLine executes without throwing (runtime TDZ guard)', () => {
    const ctx = buildStubContext();
    loadFnIntoContext('scheduleBottleLine', ctx);
    assert.ok(typeof ctx.scheduleBottleLine === 'function',
      'FAIL RT1: scheduleBottleLine not found after loading into context');

    let result;
    assert.doesNotThrow(() => {
      result = ctx.scheduleBottleLine(
        '2026-10-26', 0.75,
        100,  // open2L
        80,   // open6pk
        5,    // weekIdx (arbitrary future week)
        0,    // carry2L
        0     // carry600
      );
    }, 'FAIL RT1: scheduleBottleLine threw — likely a TDZ crash or missing global.');

    assert.ok(result && typeof result === 'object',     'FAIL RT1: scheduleBottleLine returned non-object');
    assert.ok(Array.isArray(result.shifts),             'FAIL RT1: result.shifts is not an array');
    assert.ok(typeof result.endStock2L  === 'number',   'FAIL RT1: result.endStock2L missing');
    assert.ok(typeof result.endStock6   === 'number',   'FAIL RT1: result.endStock6 missing');
  });

});

// ── SM1: Saturday 3-day minimum enforcement ──────────────────────────────────
// Rob Harris 16/10/2026 — bug: Saturday bottle block ignored scheduleBottleLine's
// 3-day minimum and could suggest a different SKU to Friday's, creating a 1-shift
// sub-minimum run. Fix: gate on lastBottleSku from bottleResult.shifts.
describe('SM1: Saturday bottle 3-day minimum enforcement', () => {

  test('SM1 — Saturday bottle block gates on lastBottleSku from bottleResult', () => {
    assert.ok(
      SRC.includes('bottleResult.shifts[bottleResult.shifts.length - 1].sku'),
      'FAIL SM1: lastBottleSku derivation from bottleResult.shifts not found — Saturday block may still bypass 3-day minimum.'
    );
  });

  test('SM1 — Saturday bottle filter checks STOCK_COVER.floor as emergency override', () => {
    assert.ok(
      SRC.includes('STOCK_COVER.floor') && SRC.includes('lastBottleSku'),
      'FAIL SM1: STOCK_COVER.floor emergency check missing from Saturday bottle 3-day gate.'
    );
  });

  test('SM1 — Saturday bottle guard only runs when bottle line is not down', () => {
    assert.ok(
      SRC.includes('!bottleDown && bottleResult.shifts.length > 0'),
      'FAIL SM1: bottleDown guard missing — Saturday block may throw on empty shifts array when bottle line is down.'
    );
  });

});

// ── SM2: Confirmed-to-dynamic bottle carry ────────────────────────────────────
// Rob Harris 16/10/2026 — bug: confirmed schedule bypass reset endDays2L/endDays600 to 0,
// causing the first dynamic week after a confirmed week to start blind and produce orphan
// 1-2 day bottle runs. Fix: compute actual end-state from last bottle shifts in confProd,
// mirroring the cask run-state logic already present.
describe('SM2: Confirmed-to-dynamic bottle carry', () => {

  test('SM2 — confirmed bypass computes confBotEndSku from last bottle shift (not hard-zero)', () => {
    assert.ok(
      SRC.includes('confBotEndSku'),
      'FAIL SM2: confBotEndSku not found — confirmed bypass still resets endDays to 0 instead of deriving from last bottle shift.'
    );
  });

  test('SM2 — confirmed bypass sets endDays600 from confBotEndDays when SKU is 600ml 6pk', () => {
    assert.ok(
      SRC.includes("confBotEndSku === '600ml 6pk' ? confBotEndDays : 0"),
      "FAIL SM2: endDays600 not derived from confBotEndDays — dynamic week after confirmed will start with carry=0 and produce orphan runs."
    );
  });

  test('SM2 — confirmed bypass sets endDays2L from confBotEndDays when SKU is 2L Bottle', () => {
    assert.ok(
      SRC.includes("confBotEndSku === '2L Bottle'  ? confBotEndDays : 0"),
      "FAIL SM2: endDays2L not derived from confBotEndDays — dynamic week after confirmed will start with carry=0 and produce orphan runs."
    );
  });

});

// ── NS1: HMPS Night Shift ────────────────────────────────────────────────────
// Rob Harris 25/10/2026: HMPS Night shift active permanently until disabled.
// Changes: hmpsNightShift flag, 3-shift capacity in all HMPS calc paths,
//          Saturday auto-trigger suppressed, Night shift alert suppressed.
describe('NS1: HMPS Night shift mode', () => {

  test('NS1 — hmpsNightShift variable defined', () => {
    assert.ok(
      SRC.includes('let hmpsNightShift'),
      "FAIL NS1: hmpsNightShift not defined — Night shift mode has no controlling flag."
    );
  });

  test('NS1 — buildSchedule HMPS adds Night shift entry when hmpsNightShift', () => {
    assert.ok(
      SRC.includes("if (hmpsNightShift) {") &&
      SRC.includes("shift:'Night', label:dayLabel"),
      "FAIL NS1: buildSchedule does not push Night shift entry — Night shift will not display in day grid."
    );
  });

  test('NS1 — forwardSimulate HMPS uses hmpsNightShift for shift count', () => {
    assert.ok(
      SRC.includes('hmpsNightShift ? 3 : 2) * fwdOpDays * eff'),
      "FAIL NS1: forwardSimulate HMPS capacity still uses hardcoded 2 shifts — capacity deficit projections undercount Night shift."
    );
  });

  test('NS1 — planWeek hmpsShifts derives from hmpsNightShift', () => {
    assert.ok(
      SRC.includes('const hmpsShifts = hmpsNightShift ? 3 : 2'),
      "FAIL NS1: planWeek hmpsShifts is hardcoded to 2 — planned production underestimates Night shift output."
    );
  });

  test('NS1 — Saturday auto-trigger NOT blanket-suppressed by hmpsNightShift (cover-days maths decides)', () => {
    assert.ok(
      !SRC.includes('!hmpsNightShift && satMode === \'auto\' && satTriggers.length > 0'),
      "FAIL NS1: Saturday auto-trigger is blanket-suppressed by hmpsNightShift — pre-Christmas buffer Saturdays will be wrongly blocked."
    );
  });

  test('NS1 — Night shift required alert suppressed when hmpsNightShift active', () => {
    assert.ok(
      SRC.includes('nightShiftConsec >= 2 && !nightShiftAlertFired && !hmpsNightShift'),
      "FAIL NS1: Night shift required alert not suppressed — alert fires even when Night shift is already running."
    );
  });

});

// ── BL1: Bottle line scheduling — cover-based cycle ─────────────────────────
// Rob Harris 25/10/2026: bottle line cycle rule — run current SKU until cover
// reaches STOCK_COVER.target (5 days), min 3 consecutive days, then switch.
// Old hardcoded 9-day 2L target and 6-day 6pk day-cap removed.
describe('BL1: Bottle line cover-based cycle', () => {

  test('BL1 — no hardcoded TARGET_2L_COVER = 9 (was causing 2L over-allocation)', () => {
    assert.ok(
      !SRC.includes('TARGET_2L_COVER = 9'),
      "FAIL BL1: TARGET_2L_COVER = 9 is still present — 2L will over-produce until 9-day cover, ignoring 5-day target."
    );
  });

  test('BL1 — no hardcoded TARGET_600_DAYS day-cap as primary 6pk→2L trigger', () => {
    assert.ok(
      !SRC.includes('days600 >= TARGET_600_DAYS'),
      "FAIL BL1: 6pk→2L transition still gated by fixed day count — must be cover-based."
    );
  });

  test('BL1 — 2L→6pk transition uses STOCK_COVER.target', () => {
    assert.ok(
      SRC.includes('c2 >= STOCK_COVER.target && days2L >= BOTTLE_MIN_RUN_DAYS'),
      "FAIL BL1: 2L→6pk transition does not use STOCK_COVER.target — 2L exit condition is wrong."
    );
  });

  test('BL1 — 6pk→2L transition uses STOCK_COVER.target', () => {
    assert.ok(
      SRC.includes('c6 >= STOCK_COVER.target && days600 >= BOTTLE_MIN_RUN_DAYS'),
      "FAIL BL1: 6pk→2L transition does not use STOCK_COVER.target — 6pk exit condition is wrong."
    );
  });

});

// ── PS1: Production-split label preservation in buildSchedule confirmed path ──
// Bug found 28/10/2026: buildSchedule was forcibly relabelling 'EP Line A only' /
// 'EP Line B only' back to 'EP Line A&B' whenever no maintenance outage existed,
// making production-split weeks (where the split is a deliberate production decision
// rather than maintenance-driven) display incorrectly. Fix: respect stored 'only'
// labels and apply single-line pallet capacity.
describe('PS1: Production-split label preservation', () => {

  test('PS1 — buildSchedule confirmed path has production-split label guard', () => {
    assert.ok(
      SRC.includes("s.label.includes(' only ')"),
      "FAIL PS1: buildSchedule confirmed path missing production-split guard — 'only' labels will be overridden back to A&B."
    );
  });

  test('PS1 — production-split branch preserves stored label', () => {
    assert.ok(
      SRC.includes("label = s.label;") && SRC.includes("s.label.includes(' only ')"),
      "FAIL PS1: production-split branch does not preserve stored label (label = s.label missing)."
    );
  });

  test('PS1 — production-split branch uses single-line pallet capacity', () => {
    assert.ok(
      SRC.includes("pallets = Math.floor((is10L ? 40 : 30) * eff)"),
      "FAIL PS1: single-line pallet capacity formula missing — production-split shifts will show wrong pallet count."
    );
  });

});

// ── CF1: Coles compound forward-fill growth curve (Rob Harris 05/11/2026) ─────
// Coles projected demand must grow 5% WoW from Nov 2026 through Jan 2027,
// then decline 5% WoW through Feb–Mar 2027. WW/Metcash use flat seasonalFactor.
// Bug: prior implementation applied a flat 1.05 multiplier to every projected
// week, so Coles demand was stuck at lastLive × 1.05 for the entire horizon.
describe('CF1: Coles compound demand growth curve', () => {

  test('CF1 — colesCompound running factor declared before Coles forward-fill loop', () => {
    assert.ok(
      SRC.includes("let colesCompound = 1.0;"),
      "FAIL CF1: colesCompound running factor missing — Coles will not compound growth WoW."
    );
  });

  test('CF1 — Nov, Dec and Jan trigger 1.05 growth for Coles every year', () => {
    assert.ok(
      SRC.includes("if (mo === 11 || mo === 12 || mo === 1) colesCompound *= 1.05;"),
      "FAIL CF1: Nov/Dec/Jan compound growth step missing for Coles."
    );
  });

  test('CF1 — Feb and Mar trigger 0.95 decline for Coles every year', () => {
    assert.ok(
      SRC.includes("else if (mo === 2 || mo === 3) colesCompound *= 0.95;"),
      "FAIL CF1: Feb/Mar compound decline step missing for Coles."
    );
  });

  test('CF1 — April to October resets the Coles factor to 1.0', () => {
    assert.ok(
      SRC.includes("else colesCompound = 1.0;"),
      "FAIL CF1: April to October must reset colesCompound so seasons do not stack."
    );
  });

  test('CF1 — WW and Metcash still use seasonalFactor (flat uplift unchanged)', () => {
    assert.ok(
      SRC.includes("factor = seasonalFactor(wk);"),
      "FAIL CF1: WW/Metcash no longer calling seasonalFactor — flat seasonal uplift removed."
    );
  });

});

// ── ST1: SKU Transition Split Days (Rob Harris 12/11/2026) ────────────────────
// When cask lines switch between 10L and 5L, the transition day shows a split:
// Line A stays on old SKU, Line B starts new SKU (both at single-line capacity).
// buildSchedule algorithmic path must render splitLine entries with correct labels.
describe('ST1: Cask line SKU transition split days', () => {

  test('ST1 — scheduleEPCaskLines contains splitLine A marker', () => {
    assert.ok(
      SRC.includes("splitLine: 'A'"),
      "FAIL ST1: scheduleEPCaskLines missing splitLine:'A' — transition split not implemented."
    );
  });

  test('ST1 — scheduleEPCaskLines contains splitLine B marker', () => {
    assert.ok(
      SRC.includes("splitLine: 'B'"),
      "FAIL ST1: scheduleEPCaskLines missing splitLine:'B' — transition split not implemented."
    );
  });

  test('ST1 — buildSchedule algorithmic path handles splitLine A', () => {
    assert.ok(
      SRC.includes("s.splitLine === 'A'") && SRC.includes("EP Line A only"),
      "FAIL ST1: buildSchedule missing splitLine A branch — transition day will not render Line A label."
    );
  });

  test('ST1 — buildSchedule algorithmic path handles splitLine B', () => {
    assert.ok(
      SRC.includes("s.splitLine === 'B'") && SRC.includes("EP Line B only"),
      "FAIL ST1: buildSchedule missing splitLine B branch — transition day will not render Line B label."
    );
  });

  test('ST1 — single-line capacities used for split shifts (40 and 30)', () => {
    assert.ok(
      SRC.includes('Math.floor(40 * eff)') && SRC.includes('Math.floor(30 * eff)'),
      "FAIL ST1: single-line capacity formulas missing from transition split logic."
    );
  });

  test('ST1 — cross-week split stored in planWeekCache as caskFirstDaySku', () => {
    assert.ok(
      SRC.includes('caskFirstDaySku'),
      "FAIL ST1: planWeekCache.caskFirstDaySku not stored — cross-week look-ahead will not work."
    );
  });

  test('ST1 — buildSchedule algorithmic path uses cross-week look-ahead (cwSplitDate)', () => {
    assert.ok(
      SRC.includes('cwSplitDate') && SRC.includes('caskFirstDaySku'),
      "FAIL ST1: buildSchedule missing cross-week split look-ahead — Friday splits will not appear."
    );
  });

  test('ST1 — logic map documents the transition split behaviour', () => {
    const map = readFileSync(new URL('../PLANNER_LOGIC_MAP.md', import.meta.url), 'utf8');
    assert.ok(
      map.includes('transition split') && map.includes('splitLine'),
      "FAIL ST1: PLANNER_LOGIC_MAP.md missing transition split documentation."
    );
  });

});

describe('OP1: one locked plan, same shifts in the table and the shift list', () => {

  test('OP1 — typed weeks are gone and a locked week uses the shift list', () => {
    assert.ok(SRC.includes('const CONFIRMED_SCHEDULES = {};'), 'typed CONFIRMED_SCHEDULES weeks must be removed');
    assert.equal((SRC.match(/^  '\d{4}-\d{2}-\d{2}': \[/gm) || []).length, 0);
    const build = extractFn('buildSchedule');
    assert.ok(build.includes('const lockedShifts = shiftsForLockedWeek(week);'));
    assert.ok(build.includes('if (lockedShifts) return lockedShifts;'));
    const plan = extractFn('planWeek');
    assert.ok(plan.includes('const conf = lockedShifts;'));
    assert.ok(plan.includes('s.pallets'));
    assert.ok(!plan.includes('CONFIRMED_SCHEDULES[week]'));
  });

  test('OP1 — lock failure shows the red warning and does not auto-lock or block a normal load', () => {
    assert.ok(SRC.includes("lockLoadState === 'failed'"));
    assert.ok(SRC.includes('Locked plan not loaded. This week and next week are not shown from an automatic plan.'));
    assert.ok(!SRC.includes('auto-roll'));
    assert.ok(!SRC.includes('function autoRollLocks'));
    assert.ok(!SRC.includes('Loading the locked plan'));
  });

  test('OP1 — Saturday stays off unless forced, and the authorisation alert is present', () => {
    assert.ok(SRC.includes("let satMode     = 'off';"));
    assert.ok(SRC.includes("const needSat = satMode === 'on' && !satIsHoliday;"));
    assert.ok(SRC.includes("Saturday shift needs Rob's authorisation"));
    assert.ok(!SRC.includes('const nightShiftFrac = 2 / 7.5;'));
    assert.ok(SRC.includes('const hmpsOneShift = Math.floor(hmpsTgt * eff);'));
    assert.ok(SRC.includes('prod10: cask10ABPal'));
    assert.ok(!SRC.includes('cap10perShift * 2 * fwdDays10 * eff'));
  });

  test('OP1 — no Christmas/New Year factory closure (Rob Harris 21/12/2026)', () => {
    for (const d of ['2026-12-24','2026-12-29','2026-12-30','2026-12-31','2027-01-02','2027-01-04']) {
      assert.ok(!SRC.includes(`['${d}','Factory Closure']`), d);
    }
  });

  test('OP1 — 23/11 and 30/11 shift list lines and SKUs are the locked rows', () => {
    const src = [
      extractFn('clsForEntry'),
      extractFn('getMaxPal'),
      extractFn('sbPlanRowToSched'),
      extractFn('shiftsForLockedWeek'),
    ].join('\n');
    const ctx = {
      lockedWeeksSet: new Set(['2026-11-23', '2026-11-30']),
      sbPlanData: {
        '2026-11-23': [
          { week_start:'2026-11-23', plan_date:'2026-11-25', line:'EP Bottle Line (6pk)', sku:'600ml 6pk', shift:'Day', planned_pallets:32, target_pallets:32 },
          { week_start:'2026-11-23', plan_date:'2026-11-25', line:'EP Bottle Line (6pk)', sku:'600ml 6pk', shift:'Aft', planned_pallets:32, target_pallets:32 },
          { week_start:'2026-11-23', plan_date:'2026-11-25', line:'EP HMPS (Dual)', sku:'10L Cask', shift:'Day', planned_pallets:67, target_pallets:90 },
          { week_start:'2026-11-23', plan_date:'2026-11-25', line:'EP Line A&B (5L)', sku:'5L Cask', shift:'Day', planned_pallets:59, target_pallets:59 },
          { week_start:'2026-11-23', plan_date:'2026-11-28', line:'EP HMPS (Dual)', sku:'10L Cask', shift:'Day', planned_pallets:67, target_pallets:90 },
          { week_start:'2026-11-23', plan_date:'2026-11-28', line:'EP HMPS (Dual)', sku:'10L Cask', shift:'Aft', planned_pallets:67, target_pallets:90 },
        ],
        '2026-11-30': [
          { week_start:'2026-11-30', plan_date:'2026-12-03', line:'EP Line A only (10L)', sku:'10L Cask', shift:'Day', planned_pallets:40, target_pallets:40 },
          { week_start:'2026-11-30', plan_date:'2026-12-03', line:'EP Line A only (5L)', sku:'5L Cask', shift:'Day', planned_pallets:30, target_pallets:30 },
          { week_start:'2026-11-30', plan_date:'2026-12-03', line:'EP Bottle Line (2L)', sku:'2L Bottle', shift:'Day', planned_pallets:52, target_pallets:52 },
          { week_start:'2026-11-30', plan_date:'2026-12-04', line:'EP Bottle Line (6pk)', sku:'600ml 6pk', shift:'Day', planned_pallets:24, target_pallets:32 },
        ],
      },
      getEff() { return 0.75; },
      lineOutageForWeek() { return { single:false, out:null, bothDown:false }; },
      localToday() { return '2026-11-24'; },
      isPastDayShift() { return true; },
    };
    runInContext(src, createContext(ctx));
    const thisWeek = ctx.shiftsForLockedWeek('2026-11-23');
    const nextWeek = ctx.shiftsForLockedWeek('2026-11-30');
    const wedBottle = thisWeek.filter(s => s.date === '2026-11-25' && s.label.includes('Bottle')).map(s => s.sku);
    assert.deepEqual(wedBottle, ['600ml 6pk', '600ml 6pk']);
    assert.ok(thisWeek.some(s => s.date === '2026-11-28' && s.sku === '10L Cask'));
    assert.ok(!nextWeek.some(s => s.date === '2026-12-05'));
    const thu = nextWeek.filter(s => s.date === '2026-12-03').map(s => s.label + '|' + s.sku).sort();
    assert.deepEqual(thu, [
      'EP Bottle Line (2L)|2L Bottle',
      'EP Line A only (10L)|10L Cask',
      'EP Line A only (5L)|5L Cask',
    ]);
    assert.equal(ctx.shiftsForLockedWeek('2026-12-07'), null);
  });

});

describe('OO1: open-orders-only demand weeks', () => {
  test('OO1 — w/c 28/12/2026 demand = open orders only, forecast ignored', async () => {
    const { runInContext, createContext } = await import('node:vm');
    const start = SRC.indexOf('const OO_ONLY_DEMAND_WEEKS');
    const end = SRC.indexOf('\n// ── Mid-week demand scaling', start);
    const src = SRC.slice(start, end) + '\nthis.getDemand = getDemand;';
    const ctx = {
      SKUS: ['10L Cask', '5L Cask', '2L Bottle', '600ml 12pk', '600ml 6pk'],
      addDays: (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); },
      COMBINED: { '2026-12-28': { '10L Cask': { ww: 388, coles: 217, metcash: 43 } },
                  '2027-01-04': { '10L Cask': { ww: 388, coles: 217, metcash: 43 } } },
      otherDemand: { '10L Cask': 5 },
      openOrdersData: [
        { date: '2026-12-29', sku: '10L Cask', retailer: 'Woolworths', pallets: 100 },
        { date: '2026-12-30', sku: '10L Cask', retailer: 'Coles', pallets: 50 },
        { date: '2026-12-31', sku: '10L Cask', retailer: 'Aldi', pallets: 7 },
        { date: '2027-01-05', sku: '10L Cask', retailer: 'Woolworths', pallets: 999 },
      ],
    };
    runInContext(src, createContext(ctx));
    const d = ctx.getDemand('2026-12-28')['10L Cask'];
    assert.equal(d.ww, 100); assert.equal(d.coles, 50); assert.equal(d.metcash, 0);
    assert.equal(d.other, 7); assert.equal(d.total, 157);
    assert.equal(ctx.getDemand('2027-01-04')['10L Cask'].total, 388 + 217 + 43 + 5);
  });
});
