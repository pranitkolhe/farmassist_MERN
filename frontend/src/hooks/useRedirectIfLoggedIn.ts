import { useIonRouter, useIonViewWillEnter } from '@ionic/react';
import { isLoggedIn } from '../utils/auth';

/** Sends an already logged-in user from an auth page (login, signup…) to the dashboard */
export const useRedirectIfLoggedIn = () => {
  const router = useIonRouter();
  useIonViewWillEnter(() => {
    if (isLoggedIn()) router.push('/home', 'root', 'replace');
  });
};
