import { Owner, Wrestler } from './types';

export type LeaderboardRow = {
  ownerId: string;
  ownerName: string;
  points: number;
  wrestlers: Wrestler[];
};

export function calculateScores(
  owners: Owner[],
  wrestlers: Wrestler[]
): LeaderboardRow[] {
  const rows: LeaderboardRow[] = owners.map((owner) => ({
    ownerId: owner.id,
    ownerName: owner.name,
    points: 0,
    wrestlers: [],
  }));

  wrestlers.forEach((wrestler) => {
    if (!wrestler.draftedBy) return;

    const row = rows.find((r) => r.ownerId === wrestler.draftedBy);
    if (!row) return;

    const score =
      (wrestler.advancementWins || 0) * 1 + (wrestler.bonusPoints || 0);

    row.points += score;
    row.wrestlers.push(wrestler);
  });

  return rows.sort((a, b) => b.points - a.points);
}
