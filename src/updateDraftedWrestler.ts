import { doc, updateDoc } from 'firebase/firestore';
import { db } from './lib/firebase';

export async function updateDraftedWrestler(
  wrestlerId: string,
  updates: {
    draftedBy: string | null;
    draftPrice: number;
    status: string;
    draftedAt?: number | null;
  }
) {
  const wrestlerRef = doc(db, 'wrestlers', wrestlerId);

  await updateDoc(wrestlerRef, {
    draftedBy: updates.draftedBy,
    draftPrice: updates.draftPrice,
    status: updates.status,
    draftedAt:
      updates.draftedBy && updates.status === 'drafted'
        ? updates.draftedAt ?? Date.now()
        : null,
  });
}
