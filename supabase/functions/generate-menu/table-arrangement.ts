/**
 * table-arrangement.ts
 * Single source of truth for table splitting, dish counts, and banquet arrangement notes
 * shared between `prompt-engineer.ts` and `post-validate.ts`.
 */

export interface TableArrangement {
  tables: number[];
  dishCount: number;
  arrangementNote: string;
}

export function splitIntoTables(totalGuests: number): number[] {
  if (totalGuests <= 10) return [totalGuests];
  if (totalGuests === 11) return [11]; // Special transition case

  // For 12+: split into roughly equal tables of 6-12 people
  // Target ~10 people per table for optimal dining experience
  const numTables = Math.ceil(totalGuests / 10);
  const baseSize = Math.floor(totalGuests / numTables);
  const remainder = totalGuests % numTables;

  const tables: number[] = [];
  for (let i = 0; i < numTables; i++) {
    const tableSize = baseSize + (i < remainder ? 1 : 0);
    tables.push(tableSize);
  }

  return tables.sort((a, b) => a - b); // Sort ascending
}

export function getDishesForTable(tableSize: number): number {
  if (tableSize === 11) return 12; // Special case
  const base = tableSize + 1;
  return base % 2 === 0 ? base : base + 1;
}

export function expectedDishCount(totalGuests: number): number {
  const tables = splitIntoTables(totalGuests);
  return Math.max(...tables.map(getDishesForTable));
}

export function getTableArrangement(totalGuests: number): TableArrangement {
  const tables = splitIntoTables(totalGuests);

  // Calculate dish count: use the maximum across all tables
  const dishCounts = tables.map(getDishesForTable);
  const dishCount = Math.max(...dishCounts);

  // Generate arrangement note
  let arrangementNote = "";
  if (tables.length === 1) {
    arrangementNote = `Single table setup for ${totalGuests} guests.`;
  } else {
    const tableDescriptions = tables.map((size, idx) => `Table ${idx + 1}: ${size} guests`);
    const servingStyle =
      tables.length === 2 ? "double" : tables.length === 3 ? "triple" : `${tables.length}-table`;
    arrangementNote = `Multi-table banquet (${servingStyle} service): ${tableDescriptions.join(", ")}. Serve the same ${dishCount} dishes at each table simultaneously for unified dining experience. Each table receives full portions scaled to their guest count.`;
  }

  return { tables, dishCount, arrangementNote };
}

export function getDishCountInstruction(
  arrangement: TableArrangement,
  hasAtmosphere: boolean
): string {
  if (arrangement.tables.length === 1) {
    // Single table
    if (!hasAtmosphere) {
      return `Create exactly ${arrangement.dishCount} dishes that build a cohesive dining narrative.`;
    }
    return `Create exactly ${arrangement.dishCount} dishes to form an elegant multi-course narrative sequence with Chinese symbolism.`;
  } else {
    // Multi-table banquet
    return `Create exactly ${arrangement.dishCount} dishes designed as a grand feast for multi-table service. ${arrangement.arrangementNote}`;
  }
}
