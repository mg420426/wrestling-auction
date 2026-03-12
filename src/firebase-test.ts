import { collection, getDocs } from 'firebase/firestore';
import { db } from './lib/firebase';

export async function testFirestoreConnection() {
  const snapshot = await getDocs(collection(db, 'settings'));

  return snapshot.docs.map((doc) => ({
    id: doc.id,
    ...doc.data(),
  }));
}
