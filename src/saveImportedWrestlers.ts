import { collection, addDoc, getDocs, deleteDoc } from 'firebase/firestore';
import { db } from './lib/firebase';
import { ImportedWrestlerRow } from './types';

export async function saveImportedWrestlers(
  rows: ImportedWrestlerRow[]
): Promise<void> {
  const wrestlersRef = collection(db, 'wrestlers');

  const existing = await getDocs(wrestlersRef);
  await Promise.all(existing.docs.map((doc) => deleteDoc(doc.ref)));

  await Promise.all(
    rows.map((row) =>
      addDoc(wrestlersRef, {
        weight: row.weight,
        seed: row.seed,
        name: row.name,
        school: row.school,
        status: 'available',
        draftedBy: null,
        draftPrice: 0,
        advancementWins: 0,
        bonusPoints: 0,
        placement: null,
      })
    )
  );
}
