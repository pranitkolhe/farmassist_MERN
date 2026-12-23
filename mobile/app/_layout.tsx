import { useEffect, useState } from 'react';
import { Stack, useRouter, useSegments, useRootNavigationState } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { isLoggedIn } from '../src/utils/auth';
import { setOnUnauthorized } from '../src/services/api';

export default function RootLayout() {
  const router = useRouter();
  const segments = useSegments();
  const navState = useRootNavigationState();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    // A 401 from any API call sends the user back to login (website behaviour).
    setOnUnauthorized(() =>
      router.replace({ pathname: '/(auth)/login', params: { expired: '1' } }),
    );
    return () => setOnUnauthorized(null);
  }, [router]);

  useEffect(() => {
    if (!navState?.key || checked) return;
    (async () => {
      const loggedIn = await isLoggedIn();
      const inAuthGroup = segments[0] === '(auth)';
      if (!loggedIn && !inAuthGroup) {
        router.replace('/(auth)/login');
      } else if (loggedIn && inAuthGroup) {
        router.replace('/(tabs)/home');
      }
      setChecked(true);
    })();
  }, [navState?.key, checked, segments, router]);

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="fertilizer" />
        <Stack.Screen name="weather" />
        <Stack.Screen name="gov-schemes" />
        <Stack.Screen name="buy-sell" />
        <Stack.Screen name="crop-calendar" />
        <Stack.Screen name="disease-detection" />
        <Stack.Screen name="disease-result" />
        <Stack.Screen name="yeild-prediction" />
        <Stack.Screen name="crop-reports" />
      </Stack>
    </>
  );
}
