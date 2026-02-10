/**
 * Calendar Module Index
 * Central export for all calendar functionality
 *
 * ## Modification Guide
 * - **Design Tweak**: No visual tokens here; see `cultural-events/visualIdentity.ts`.
 * - **Logic Swap**: This is a barrel file. Add/remove sub-module exports as needed.
 * - **Data Source**: Re-exports from `calendarCore`, `festivals`, and `solarTerms`.
 */

export * from './calendarCore';
export * from './festivals';
export * from './solarTerms';
