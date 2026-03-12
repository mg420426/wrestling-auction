import { doc, updateDoc } from 'firebase/firestore';
import { db } from './lib/firebase';

export async function clearDraftPick(wrestlerId: string) {
  const wrestlerRef = doc(db, 'wrestlers', wrestlerId);

  await updateDoc(wrestlerRef, {
    draftedBy: null,
    draftPrice: 0,
    draftedAt: null,
    status: 'available',
  });
}
