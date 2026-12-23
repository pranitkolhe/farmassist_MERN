import * as Location from 'expo-location';

export interface Coords {
  lat: number;
  lon: number;
}

/** Resolves to the device position, or null if unavailable/denied within the timeout. */
export const getPosition = async (timeout = 8000): Promise<Coords | null> => {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return null;
    const pos = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), timeout)),
    ]);
    return { lat: pos.coords.latitude, lon: pos.coords.longitude };
  } catch {
    return null;
  }
};
