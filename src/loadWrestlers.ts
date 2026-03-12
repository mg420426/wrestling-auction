import { collection, getDocs, query, orderBy } from 'firebase/firestore';
import { db } from './lib/firebase';
import { Wrestler } from './types';

export async function loadWrestlers(): Promise<Wrestler[]> {
  const q = query(collection(db, 'wrestlers'), orderBy('weight', 'asc'));

  const snapshot = await getDocs(q);

  return snapshot.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<Wrestler, 'id'>),
  }));
}
