export type Owner = {
  id: string;
  name: string;
  active: boolean;
  sortOrder: number;
  duplicatePenaltyCount?: number;
};

export type Settings = {
  id: string;
  title: string;
  budgetCap: number;
  minEntry: number;
  minBid: number;
  duplicatePenalty: number;
  draftStatus: string;
  tournamentStatus: string;
  overBudgetPenaltyAmount?: number;

  teamPayout1?: number;
  teamPayout2?: number;
  teamPayout3?: number;
  teamPayout4?: number;
  teamPayout5?: number;

  aaPayout1?: number;
  aaPayout2?: number;
  aaPayout3?: number;
  aaPayout4?: number;
  aaPayout5?: number;
  aaPayout6?: number;
  aaPayout7?: number;
  aaPayout8?: number;

  propOutstandingWrestler?: number;
  propFastestPin?: number;
  propMostPinsLeastTime?: number;
  propFastestTechFall?: number;
};

export type Wrestler = {
  id: string;
  weight: string;
  seed: number;
  name: string;
  school: string;
  status: string;
  draftedBy: string | null;
  draftPrice: number;
  draftedAt?: number | null;

  advancementPoints: number;
  bonusPoints: number;
  placementPoints: number;
  placement: number | null;
  teamPointsTotal: number;
};

export type ImportedWrestlerRow = {
  weight: string;
  seed: number;
  name: string;
  school: string;
};

export type OwnerFinanceRow = {
  ownerId: string;
  ownerName: string;
  auctionSpend: number;
  duplicatePenaltyCount: number;
  duplicatePenaltyTotal: number;
  overBudgetPenaltyApplied: boolean;
  overBudgetPenaltyTotal: number;
  totalContribution: number;
  teamPoints: number;
  wrestlers: Wrestler[];
  uniqueWeightsFilled: number;
  totalDraftedWrestlers: number;
  isDraftComplete: boolean;
};

export type UndoStackItem = {
  wrestlerId: string;
  previousTurnIndex: number;
  previousDirection: 1 | -1;
};

export type PropBetResult = {
  key: string;
  label: string;
  amount: number;
  winningWrestlerId: string | null;
};

export type OwnerPayoutRow = {
  ownerId: string;
  ownerName: string;
  teamPoints: number;
  auctionSpend: number;
  penalties: number;
  totalContribution: number;
  projectedTeamPayout: number;
  aaPayout: number;
  propPayout: number;
  totalPayout: number;
  netProfit: number;
};

export type TrackSyncStubResult = {
  wrestlerName: string;
  school: string;
  weight: string;
  advancementPoints: number;
  bonusPoints: number;
  placementPoints: number;
  placement: number | null;
  teamPointsTotal: number;
};
