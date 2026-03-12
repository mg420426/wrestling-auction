import { collection, getDocs, query, orderBy } from 'firebase/firestore';
import { db } from './lib/firebase';
import { Owner } from './types';

export async function loadOwners(): Promise<Owner[]> {
  const q = query(collection(db, 'owners'), orderBy('sortOrder', 'asc'));

  const snapshot = await getDocs(q);

  return snapshot.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Omit<Owner, 'id'>),
  }));
}
