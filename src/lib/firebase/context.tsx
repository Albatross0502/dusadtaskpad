import { onAuthStateChanged, type User } from 'firebase/auth';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { auth, testConnection, type FirebaseConnectionCheckResult } from './config';

interface FirebaseContextValue {
  authReady: boolean;
  user: User | null;
  connection: FirebaseConnectionCheckResult | null;
}

const FirebaseContext = createContext<FirebaseContextValue>({
  authReady: false,
  user: null,
  connection: null,
});

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [connection, setConnection] = useState<FirebaseConnectionCheckResult | null>(null);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      if (!active) return;
      setUser(nextUser);
      setAuthReady(true);
    });
    void testConnection().then((result) => {
      if (active) setConnection(result);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return (
    <FirebaseContext.Provider value={{ authReady, user, connection }}>
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase(): FirebaseContextValue {
  return useContext(FirebaseContext);
}
