import { doc, updateDoc } from 'firebase/firestore';
import { db } from './lib/firebase';

export async function updateOwnerPenalty(
  ownerId: string,
  duplicatePenaltyCount: number
) {
  const ownerRef = doc(db, 'owners', ownerId);

  await updateDoc(ownerRef, {
    duplicatePenaltyCount: Math.max(0, duplicatePenaltyCount),
  });
}
