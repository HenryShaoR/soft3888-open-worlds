import React, { useState, useEffect, useCallback } from "react";
import { invalidateApiCache } from "../../utils/apiCache";
import {
  AuthContext,
  type User,
} from "./authContextInstance";

export type { User, AuthContextType } from "./authContextInstance";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const setUserSession = useCallback((userData: User) => {
    invalidateApiCache();
    setUser(userData);
  }, []);

  const clearUserSession = useCallback(() => {
    invalidateApiCache();
    setUser(null);
  }, []);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    try {
      const response = await fetch(`${API_URL}/users/me`, {
        method: "GET",
        credentials: "include",
      });

      if (response.ok) {
        const data = await response.json();
        if (data?.user) {
          setUserSession(data.user);
          return data.user;
        }
      } else if (response.status === 401) {
        // Backend session expired or invalid
        clearUserSession();
      }
    } catch (error) {
      console.error("Session verification failed:", error);
    }
    return null;
  }, [setUserSession, clearUserSession]);

  const logout = useCallback(async () => {
    try {
      await fetch(`${API_URL}/logout`, {
        method: "GET",
        credentials: "include",
      });
    } catch (error) {
      console.error("Logout request error:", error);
    } finally {
      clearUserSession();
    }
  }, [clearUserSession]);

  // Background session verification on mount
  useEffect(() => {
    let isMounted = true;

    const checkSession = async () => {
      try {
        const response = await fetch(`${API_URL}/users/me`, {
          method: "GET",
          credentials: "include",
        });

        if (!isMounted) return;

        if (response.ok) {
          const data = await response.json();
          if (data?.user) {
            setUserSession(data.user);
          }
        } else if (response.status === 401) {
          clearUserSession();
        }
      } catch (error) {
        console.error("Background session check failed:", error);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    checkSession();

    return () => {
      isMounted = false;
    };
  }, [setUserSession, clearUserSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        setUserSession,
        clearUserSession,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
