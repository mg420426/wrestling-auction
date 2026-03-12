import { Owner, OwnerFinanceRow, Settings, Wrestler } from './types';

export function calculateOwnerFinance(
  owners: Owner[],
  wrestlers: Wrestler[],
  settings: Settings | null
): OwnerFinanceRow[] {
  if (!settings) return [];

  const overBudgetPenaltyAmount =
    settings.overBudgetPenaltyAmount ?? settings.duplicatePenalty;

  const rows: OwnerFinanceRow[] = owners.map((owner) => {
    const ownerWrestlers = wrestlers.filter(
      (wrestler) => wrestler.draftedBy === owner.id
    );

    const auctionSpend = ownerWrestlers.reduce(
      (sum, wrestler) => sum + (wrestler.draftPrice || 0),
      0
    );

    const uniqueWeightsFilled = new Set(
      ownerWrestlers.map((wrestler) => wrestler.weight)
    ).size;

    const totalDraftedWrestlers = ownerWrestlers.length;
    const isDraftComplete = uniqueWeightsFilled >= 10;

    const duplicatePenaltyCount = owner.duplicatePenaltyCount || 0;
    const duplicatePenaltyTotal =
      duplicatePenaltyCount * settings.duplicatePenalty;

    const overBudgetPenaltyApplied = auctionSpend > settings.budgetCap;
    const overBudgetPenaltyTotal = overBudgetPenaltyApplied
      ? overBudgetPenaltyAmount
      : 0;

    const teamPoints = ownerWrestlers.reduce((sum, wrestler) => {
      return sum + (wrestler.teamPointsTotal || 0);
    }, 0);

    const totalContribution =
      auctionSpend + duplicatePenaltyTotal + overBudgetPenaltyTotal;

    return {
      ownerId: owner.id,
      ownerName: owner.name,
      auctionSpend,
      duplicatePenaltyCount,
      duplicatePenaltyTotal,
      overBudgetPenaltyApplied,
      overBudgetPenaltyTotal,
      totalContribution,
      teamPoints,
      wrestlers: ownerWrestlers,
      uniqueWeightsFilled,
      totalDraftedWrestlers,
      isDraftComplete,
    };
  });

  return rows.sort((a, b) => {
    return (
      b.teamPoints - a.teamPoints || a.ownerName.localeCompare(b.ownerName)
    );
  });
}
