const { getDefaultConfig } = require('expo/metro-config');

process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY =
  process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ||
  process.env.CLERK_PUBLISHABLE_KEY ||
  '';
process.env.EXPO_PUBLIC_CLERK_PROXY_URL =
  process.env.EXPO_PUBLIC_CLERK_PROXY_URL ||
  '';
process.env.EXPO_PUBLIC_WEB_URL =
  process.env.EXPO_PUBLIC_WEB_URL ||
  'https://buckets.herewegovacations.com';

module.exports = getDefaultConfig(__dirname);
