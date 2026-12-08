import { Redirect } from 'expo-router';
import { useAuth } from '../auth/AuthContext';

export default function Index() {
  const { user } = useAuth();
  if (!user) return <Redirect href="/sign-in" />;
  return <Redirect href={user.role === 'tenant' ? '/home' : '/dashboard'} />;
}
