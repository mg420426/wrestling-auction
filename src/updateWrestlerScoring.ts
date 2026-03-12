import { doc, updateDoc } from 'firebase/firestore';
import { db } from './lib/firebase';

export async function updateWrestlerScoring(
  wrestlerId: string,
  updates: {
    advancementPoints: number;
    bonusPoints: number;
    placementPoints: number;
    placement: number | null;
  }
) {
  const teamPointsTotal =
    (updates.advancementPoints || 0) +
    (updates.bonusPoints || 0) +
    (updates.placementPoints || 0);

  const wrestlerRef = doc(db, 'wrestlers', wrestlerId);

  await updateDoc(wrestlerRef, {
    advancementPoints: updates.advancementPoints,
    bonusPoints: updates.bonusPoints,
    placementPoints: updates.placementPoints,
    placement: updates.placement,
    teamPointsTotal,
  });
}
