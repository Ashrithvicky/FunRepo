import { Platform } from 'react-native';

// Android emulators reach the host machine through 10.0.2.2. Physical devices and
// production builds must set EXPO_PUBLIC_API_URL (e.g. https://api.example.com/api/v1).
const devHost = Platform.OS === 'android' ? '10.0.2.2' : 'localhost';
const configured = (process.env.EXPO_PUBLIC_API_URL ?? '').trim().replace(/\/+$/, '');

export const API_BASE = configured || `http://${devHost}:5000/api/v1`;
