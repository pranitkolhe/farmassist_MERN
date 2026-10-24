export interface Coords {
  lat: number;
  lon: number;
}

/** Resolves to the device position, or null if unavailable/denied within the timeout */
export const getPosition = (timeout = 8000): Promise<Coords | null> =>
  new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => resolve(null),
      { timeout, maximumAge: 10 * 60 * 1000 }
    );
  });
