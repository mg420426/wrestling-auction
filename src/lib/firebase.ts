import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyAbZrsrF8cvexWlpLgjAbII0HBMT7fKZfs',
  authDomain: 'ncaa-wrestling-auction-draft.firebaseapp.com',
  projectId: 'ncaa-wrestling-auction-draft',
  storageBucket: 'ncaa-wrestling-auction-draft.firebasestorage.app',
  messagingSenderId: '1033585138414',
  appId: '1:1033585138414:web:f672730fd772ed140ff1fc',
};

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app);
