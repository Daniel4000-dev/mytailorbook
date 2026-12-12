import fs from 'node:fs';
import path from 'node:path';

function compareSnapshots(stagingPath, prodPath) {
  if (!fs.existsSync(stagingPath) || !fs.existsSync(prodPath)) {
    console.error('Usage: node scripts/compare_snapshots.mjs <staging_snapshot.json> <prod_snapshot.json>');
    process.exit(1);
  }

  const staging = JSON.parse(fs.readFileSync(stagingPath, 'utf8'));
  const prod = JSON.parse(fs.readFileSync(prodPath, 'utf8'));

  console.log('================================================================');
  console.log('STAGING VS PRODUCTION STRUCTURAL SCHEMA COMPARISON');
  console.log('================================================================\n');

  // 1. Migrations
  const stagingMigs = new Set(staging.migrations || []);
  const prodMigs = new Set(prod.migrations || []);
  const missingMigs = [...stagingMigs].filter(m => !prodMigs.has(m)).sort();
  console.log(`[1] MIGRATIONS:`);
  console.log(`  - Staging total: ${stagingMigs.size}`);
  console.log(`  - Production total: ${prodMigs.size}`);
  if (missingMigs.length > 0) {
    console.log(`  - MISSING IN PROD (${missingMigs.length}): ${missingMigs.join(', ')}`);
  } else {
    console.log(`  - All migration versions are present in both.`);
  }
  console.log();

  // 2. Tables
  const stagingTables = new Map((staging.tables || []).map(t => [t.table, t]));
  const prodTables = new Map((prod.tables || []).map(t => [t.table, t]));
  const missingTables = [...stagingTables.keys()].filter(t => !prodTables.has(t)).sort();
  console.log(`[2] TABLES:`);
  if (missingTables.length > 0) {
    console.log(`  - MISSING IN PROD (${missingTables.length}):`);
    missingTables.forEach(t => console.log(`      + ${t}`));
  } else {
    console.log(`  - All tables in Staging exist in Production.`);
  }
  console.log();

  // 3. Columns
  const stagingCols = new Map((staging.columns || []).map(c => [`${c.table}.${c.column}`, c]));
  const prodCols = new Map((prod.columns || []).map(c => [`${c.table}.${c.column}`, c]));
  const missingCols = [...stagingCols.keys()].filter(k => !prodCols.has(k)).sort();
  console.log(`[3] COLUMNS:`);
  if (missingCols.length > 0) {
    console.log(`  - MISSING IN PROD (${missingCols.length}):`);
    missingCols.forEach(k => {
      const c = stagingCols.get(k);
      console.log(`      + ${k} (${c.type}, nullable: ${c.nullable}, default: ${c.default})`);
    });
  } else {
    console.log(`  - All columns in Staging exist in Production.`);
  }
  console.log();

  // 4. Enums
  const stagingEnums = new Map((staging.enums || []).map(e => [e.enum, e.values || []]));
  const prodEnums = new Map((prod.enums || []).map(e => [e.enum, e.values || []]));
  console.log(`[4] CUSTOM ENUMS:`);
  let enumDiscrepancies = 0;
  for (const [enumName, sVals] of stagingEnums) {
    if (!prodEnums.has(enumName)) {
      console.log(`  - MISSING ENUM IN PROD: ${enumName} [${sVals.join(', ')}]`);
      enumDiscrepancies++;
    } else {
      const pVals = new Set(prodEnums.get(enumName));
      const missingVals = sVals.filter(v => !pVals.has(v));
      if (missingVals.length > 0) {
        console.log(`  - ENUM ${enumName} MISSING LABELS IN PROD: ${missingVals.join(', ')}`);
        enumDiscrepancies++;
      }
    }
  }
  if (enumDiscrepancies === 0) {
    console.log(`  - All enums and values are identical.`);
  }
  console.log();

  // 5. RLS Policies
  const stagingPolicies = new Map((staging.rls_policies || []).map(p => [`${p.table}.${p.policy_name}`, p]));
  const prodPolicies = new Map((prod.rls_policies || []).map(p => [`${p.table}.${p.policy_name}`, p]));
  const missingPolicies = [...stagingPolicies.keys()].filter(k => !prodPolicies.has(k)).sort();
  console.log(`[5] RLS POLICIES:`);
  if (missingPolicies.length > 0) {
    console.log(`  - MISSING IN PROD (${missingPolicies.length}):`);
    missingPolicies.forEach(k => console.log(`      + ${k}`));
  } else {
    console.log(`  - All RLS policies in Staging exist in Production.`);
  }
  console.log();

  // 6. Indexes
  const stagingIndexes = new Set((staging.indexes || []).map(i => i.index_name));
  const prodIndexes = new Set((prod.indexes || []).map(i => i.index_name));
  const missingIndexes = [...stagingIndexes].filter(i => !prodIndexes.has(i)).sort();
  console.log(`[6] INDEXES:`);
  if (missingIndexes.length > 0) {
    console.log(`  - MISSING IN PROD (${missingIndexes.length}):`);
    missingIndexes.forEach(i => console.log(`      + ${i}`));
  } else {
    console.log(`  - All indexes in Staging exist in Production.`);
  }
  console.log();

  // 7. Functions & Triggers
  const stagingFuncs = new Set((staging.functions || []).map(f => f.function_name));
  const prodFuncs = new Set((prod.functions || []).map(f => f.function_name));
  const missingFuncs = [...stagingFuncs].filter(f => !prodFuncs.has(f)).sort();
  console.log(`[7] FUNCTIONS:`);
  if (missingFuncs.length > 0) {
    console.log(`  - MISSING IN PROD (${missingFuncs.length}):`);
    missingFuncs.forEach(f => console.log(`      + ${f}`));
  } else {
    console.log(`  - All functions in Staging exist in Production.`);
  }
  console.log();

  console.log('================================================================');
  console.log('DIAGNOSIS COMPLETE.');
  console.log('================================================================');
}

const args = process.argv.slice(2);
compareSnapshots(args[0] || 'staging_snapshot.json', args[1] || 'prod_snapshot.json');

