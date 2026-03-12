import {
  OwnerFinanceRow,
  OwnerPayoutRow,
  PropBetResult,
  Settings,
} from './types';

function getTeamPayouts(settings: Settings) {
  return [
    settings.teamPayout1 ?? 0.22,
    settings.teamPayout2 ?? 0.145,
    settings.teamPayout3 ?? 0.1,
    settings.teamPayout4 ?? 0.075,
    settings.teamPayout5 ?? 0.06,
  ];
}

function getAAPayoutAmount(
  place: number | null,
  pot: number,
  settings: Settings
) {
  if (!place) return 0;

  const map: Record<number, number> = {
    1: settings.aaPayout1 ?? 0.01,
    2: settings.aaPayout2 ?? 0.0064,
    3: settings.aaPayout3 ?? 0.0039,
    4: settings.aaPayout4 ?? 0.0034,
    5: settings.aaPayout5 ?? 0.0021,
    6: settings.aaPayout6 ?? 0.0012,
    7: settings.aaPayout7 ?? 0.0009,
    8: settings.aaPayout8 ?? 0.0007,
  };

  return pot * (map[place] || 0);
}

export function getDefaultPropBets(settings: Settings): PropBetResult[] {
  return [
    {
      key: 'outstandingWrestler',
      label: 'Outstanding Wrestler',
      amount: settings.propOutstandingWrestler ?? 0.04,
      winningWrestlerId: null,
    },
    {
      key: 'fastestPin',
      label: 'Fastest Pin',
      amount: settings.propFastestPin ?? 0.025,
      winningWrestlerId: null,
    },
    {
      key: 'mostPinsLeastTime',
      label: 'Most Pins Least Time',
      amount: settings.propMostPinsLeastTime ?? 0.025,
      winningWrestlerId: null,
    },
    {
      key: 'fastestTechFall',
      label: 'Fastest Tech Fall',
      amount: settings.propFastestTechFall ?? 0.025,
      winningWrestlerId: null,
    },
  ];
}

export function calculatePayouts(
  ownerFinance: OwnerFinanceRow[],
  settings: Settings,
  propBets: PropBetResult[]
): OwnerPayoutRow[] {
  const totalPot = ownerFinance.reduce(
    (sum, row) => sum + row.totalContribution,
    0
  );

  const rankedByPoints = [...ownerFinance].sort(
    (a, b) =>
      b.teamPoints - a.teamPoints || a.ownerName.localeCompare(b.ownerName)
  );

  const teamPayouts = getTeamPayouts(settings);

  return rankedByPoints.map((row, index) => {
    const projectedTeamPayout =
      index < teamPayouts.length ? totalPot * teamPayouts[index] : 0;

    const aaPayout = row.wrestlers.reduce((sum, wrestler) => {
      return sum + getAAPayoutAmount(wrestler.placement, totalPot, settings);
    }, 0);

    const propPayout = propBets.reduce((sum, prop) => {
      if (!prop.winningWrestlerId) return sum;

      const ownerHasWinner = row.wrestlers.some(
        (wrestler) => wrestler.id === prop.winningWrestlerId
      );

      return ownerHasWinner ? sum + totalPot * prop.amount : sum;
    }, 0);

    const totalPayout = projectedTeamPayout + aaPayout + propPayout;
    const netProfit = totalPayout - row.totalContribution;

    return {
      ownerId: row.ownerId,
      ownerName: row.ownerName,
      teamPoints: row.teamPoints,
      auctionSpend: row.auctionSpend,
      penalties: row.duplicatePenaltyTotal + row.overBudgetPenaltyTotal,
      totalContribution: row.totalContribution,
      projectedTeamPayout,
      aaPayout,
      propPayout,
      totalPayout,
      netProfit,
    };
  });
}
