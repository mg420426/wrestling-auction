import { updateWrestlerScoring } from './updateWrestlerScoring';
import { TrackSyncStubResult, Wrestler } from './types';

export type TrackSyncReviewRow = {
  importRow: TrackSyncStubResult;
  matchedWrestlerId: string | null;
  matchedWrestlerName: string | null;
  matchedSchool: string | null;
  matchedWeight: string | null;
  status: 'matched' | 'unmatched';
  matchMethod: 'name+school' | 'name+weight' | 'manual' | 'none';
  currentAdvancementPoints: number;
  currentBonusPoints: number;
  currentPlacementPoints: number;
  currentPlacement: number | null;
  currentTeamPointsTotal: number;
};

function normalize(value: string) {
  return value.trim().toLowerCase();
}

function buildMatchedRow(
  row: TrackSyncStubResult,
  match: Wrestler,
  matchMethod: 'name+school' | 'name+weight' | 'manual'
): TrackSyncReviewRow {
  return {
    importRow: row,
    matchedWrestlerId: match.id,
    matchedWrestlerName: match.name,
    matchedSchool: match.school,
    matchedWeight: match.weight,
    status: 'matched',
    matchMethod,
    currentAdvancementPoints: match.advancementPoints || 0,
    currentBonusPoints: match.bonusPoints || 0,
    currentPlacementPoints: match.placementPoints || 0,
    currentPlacement: match.placement ?? null,
    currentTeamPointsTotal: match.teamPointsTotal || 0,
  };
}

export function buildTrackSyncReviewRows(
  importedRows: TrackSyncStubResult[],
  wrestlers: Wrestler[]
): TrackSyncReviewRow[] {
  return importedRows.map((row) => {
    const exactNameSchool = wrestlers.find(
      (wrestler) =>
        normalize(wrestler.name) === normalize(row.wrestlerName) &&
        normalize(wrestler.school) === normalize(row.school)
    );

    if (exactNameSchool) {
      return buildMatchedRow(row, exactNameSchool, 'name+school');
    }

    const exactNameWeight = wrestlers.find(
      (wrestler) =>
        normalize(wrestler.name) === normalize(row.wrestlerName) &&
        normalize(wrestler.weight) === normalize(row.weight)
    );

    if (exactNameWeight) {
      return buildMatchedRow(row, exactNameWeight, 'name+weight');
    }

    return {
      importRow: row,
      matchedWrestlerId: null,
      matchedWrestlerName: null,
      matchedSchool: null,
      matchedWeight: null,
      status: 'unmatched',
      matchMethod: 'none',
      currentAdvancementPoints: 0,
      currentBonusPoints: 0,
      currentPlacementPoints: 0,
      currentPlacement: null,
      currentTeamPointsTotal: 0,
    };
  });
}

export function rematchTrackSyncRow(
  reviewRow: TrackSyncReviewRow,
  wrestlerId: string,
  wrestlers: Wrestler[]
): TrackSyncReviewRow {
  const match = wrestlers.find((w) => w.id === wrestlerId);

  if (!match) {
    return {
      ...reviewRow,
      matchedWrestlerId: null,
      matchedWrestlerName: null,
      matchedSchool: null,
      matchedWeight: null,
      status: 'unmatched',
      matchMethod: 'none',
      currentAdvancementPoints: 0,
      currentBonusPoints: 0,
      currentPlacementPoints: 0,
      currentPlacement: null,
      currentTeamPointsTotal: 0,
    };
  }

  return buildMatchedRow(reviewRow.importRow, match, 'manual');
}

export async function applyTrackSyncResults(
  reviewRows: TrackSyncReviewRow[]
): Promise<void> {
  const matchedRows = reviewRows.filter((row) => row.matchedWrestlerId);

  await Promise.all(
    matchedRows.map((row) =>
      updateWrestlerScoring(row.matchedWrestlerId as string, {
        advancementPoints: row.importRow.advancementPoints,
        bonusPoints: row.importRow.bonusPoints,
        placementPoints: row.importRow.placementPoints,
        placement: row.importRow.placement,
      })
    )
  );
}

export async function applySingleTrackSyncRow(
  reviewRow: TrackSyncReviewRow
): Promise<void> {
  if (!reviewRow.matchedWrestlerId) return;

  await updateWrestlerScoring(reviewRow.matchedWrestlerId, {
    advancementPoints: reviewRow.importRow.advancementPoints,
    bonusPoints: reviewRow.importRow.bonusPoints,
    placementPoints: reviewRow.importRow.placementPoints,
    placement: reviewRow.importRow.placement,
  });
}
