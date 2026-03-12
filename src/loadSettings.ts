import { doc, getDoc } from 'firebase/firestore';
import { db } from './lib/firebase';

export async function loadSettings() {
  const ref = doc(db, 'settings', 'global');
  const snapshot = await getDoc(ref);

  if (!snapshot.exists()) return null;

  return {
    id: snapshot.id,
    ...snapshot.data(),
  };
}
