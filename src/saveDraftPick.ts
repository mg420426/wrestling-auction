import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from './lib/firebase';

export async function saveDraftPick(
  wrestlerId: string,
  ownerId: string,
  draftPrice: number
) {
  const wrestlerRef = doc(db, 'wrestlers', wrestlerId);
  const wrestlerSnap = await getDoc(wrestlerRef);

  if (!wrestlerSnap.exists()) {
    throw new Error('Wrestler not found.');
  }

  const wrestlerData = wrestlerSnap.data();

  if (wrestlerData.draftedBy || wrestlerData.status === 'drafted') {
    throw new Error('That wrestler has already been drafted.');
  }

  await updateDoc(wrestlerRef, {
    draftedBy: ownerId,
    draftPrice,
    status: 'drafted',
  });
}
