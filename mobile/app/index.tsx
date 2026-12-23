import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import Loading from '../src/components/Loading';
import { isLoggedIn } from '../src/utils/auth';

/** Entry route: / -> /(tabs)/home when logged in, /(auth)/login otherwise. */
export default function Index() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    (async () => {
      const loggedIn = await isLoggedIn();
      router.replace(loggedIn ? '/(tabs)/home' : '/(auth)/login');
      setChecking(false);
    })();
  }, [router]);

  return checking ? <Loading text="Loading FarmAssist…" /> : null;
}
