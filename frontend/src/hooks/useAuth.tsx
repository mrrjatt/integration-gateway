import React, { createContext, useContext, useState, useCallback } from 'react';

interface AuthCtx {
  apiKey: string | null;
  setApiKey: (key: string | null) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthCtx>({
  apiKey: null,
  setApiKey: () => {},
  logout: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [apiKey, setApiKeyState] = useState<string | null>(
    () => sessionStorage.getItem('gw_api_key'),
  );

  const setApiKey = useCallback((key: string | null) => {
    if (key) {
      sessionStorage.setItem('gw_api_key', key);
    } else {
      sessionStorage.removeItem('gw_api_key');
    }
    setApiKeyState(key);
  }, []);

  const logout = useCallback(() => setApiKey(null), [setApiKey]);

  return (
    <AuthContext.Provider value={{ apiKey, setApiKey, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
