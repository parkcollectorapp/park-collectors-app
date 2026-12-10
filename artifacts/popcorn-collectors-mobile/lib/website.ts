import { Alert, Linking } from 'react-native';

export function websiteUrl(path = '/') {
  const origin = process.env.EXPO_PUBLIC_WEB_URL?.trim();
  if (!origin) return null;
  return new URL(path, origin).toString();
}

export async function openWebsite(path = '/') {
  const url = websiteUrl(path);
  if (!url) {
    Alert.alert('Website unavailable', 'The Park Collectors website address is not configured in this build.');
    return;
  }
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Could not open the website', 'Please try again in a moment.');
  }
}
