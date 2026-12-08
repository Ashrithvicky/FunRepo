import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { User, Property } from '../types';
import { api } from '../services/api';

interface AuthContextType {
  user: User | null;
  token: string | null;
  properties: Property[];
  activeProperty: Property | null;
  loading: boolean;
  signIn: (email: string, pass: string, expectedRole?: User['role']) => Promise<void>;
  logout: () => void;
  switchProperty: (propId: number, fallbackProp?: Property) => void;
  refreshProperties: () => Promise<void>;
  updateUser: (partial: Partial<User>) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(localStorage.getItem('staydesk_token'));
  const [properties, setProperties] = useState<Property[]>([]);
  const [activeProperty, setActiveProperty] = useState<Property | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const skipNextProfileFetchRef = useRef(false);

  const fetchProfile = async () => {
    try {
      const data = await api.getMe();
      setUser(data.user);
      setProperties(data.properties || []);

      const savedPropId = localStorage.getItem('staydesk_active_prop');
      const found = data.properties?.find((p) => String(p.id) === savedPropId) || data.properties?.[0] || null;
      setActiveProperty(found);
    } catch (err) {
      console.error('Failed to restore session:', err);
      logout();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    if (skipNextProfileFetchRef.current) {
      skipNextProfileFetchRef.current = false;
      setLoading(false);
      return;
    }
    fetchProfile();
  }, [token]);

  const signIn = async (email: string, pass: string, expectedRole?: User['role']) => {
    const { token: newToken, user: newUser } = await api.signIn(email, pass);
    if (expectedRole && newUser.role !== expectedRole) {
      localStorage.removeItem('staydesk_refresh');
      const roleName = newUser.role === 'superadmin' ? 'Super Admin' : newUser.role === 'admin' ? 'Admin' : 'Tenant';
      throw new Error('This account is registered as a ' + roleName + '. Please use the matching sign-in page.');
    }

    localStorage.setItem('staydesk_token', newToken);
    try {
      const data = await api.getMe();
      const nextProperties = data.properties || [];
      const defaultProp = nextProperties[0] || null;
      if (defaultProp) {
        localStorage.setItem('staydesk_active_prop', String(defaultProp.id));
      }
      skipNextProfileFetchRef.current = true;
      setProperties(nextProperties);
      setActiveProperty(defaultProp);
      setUser(data.user || newUser);
      setToken(newToken);
    } catch (err) {
      localStorage.removeItem('staydesk_token');
      localStorage.removeItem('staydesk_refresh');
      throw err;
    }
  };

  const clearLocalSession = () => {
    localStorage.removeItem('staydesk_token');
    localStorage.removeItem('staydesk_refresh');
    localStorage.removeItem('staydesk_active_prop');
    setToken(null);
    setUser(null);
    setProperties([]);
    setActiveProperty(null);
  };

  const logout = () => {
    void api.logout();
    clearLocalSession();
  };

  useEffect(() => {
    window.addEventListener('staydesk:session-expired', clearLocalSession);
    return () => window.removeEventListener('staydesk:session-expired', clearLocalSession);
  }, []);

  const switchProperty = (propId: number, fallbackProp?: Property) => {
    const p = properties.find((item) => item.id === propId) || fallbackProp;
    if (p) {
      setActiveProperty(p);
      localStorage.setItem('staydesk_active_prop', String(p.id));
    }
  };

  const refreshProperties = async () => {
    try {
      const props = await api.getProperties();
      setProperties(props);
      if (activeProperty) {
        const updated = props.find((p) => p.id === activeProperty.id) || props[0] || null;
        setActiveProperty(updated);
      } else if (props.length > 0) {
        setActiveProperty(props[0]);
      }
    } catch (err) {
      console.error('Error refreshing properties:', err);
    }
  };

  const updateUser = (partial: Partial<User>) => {
    setUser((prev) => (prev ? { ...prev, ...partial } : prev));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        properties,
        activeProperty,
        loading,
        signIn,
        logout,
        switchProperty,
        refreshProperties,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
