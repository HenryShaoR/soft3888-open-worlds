import React, { useState, useEffect, useCallback } from "react";
import { invalidateApiCache } from "../../utils/apiCache";
import {
  AuthContext,
  USER_STORAGE_KEY,
  type User,
} from "./authContextInstance";

export type { User, AuthContextType } from "./authContextInstance";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Synchronous initialization from localStorage for instant rendering without UI flicker
  const [user, setUser] = useState<User | null>(() => {
    try {
      const saved = localStorage.getItem(USER_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as User) : null;
    } catch {
      return null;
    }
  });

  const [isLoading, setIsLoading] = useState(true);

  const setUserSession = useCallback((userData: User) => {
    invalidateApiCache();
    setUser(userData);
    try {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(userData));
    } catch (e) {
      console.error("Failed to write user to localStorage:", e);
    }
  }, []);

  const clearUserSession = useCallback(() => {
    invalidateApiCache();
    setUser(null);
    try {
      localStorage.removeItem(USER_STORAGE_KEY);
    } catch (e) {
      console.error("Failed to remove user from localStorage:", e);
    }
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

    // Sync auth state across browser tabs in real time
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === USER_STORAGE_KEY) {
        if (e.newValue) {
          try {
            setUser(JSON.parse(e.newValue));
          } catch {
            setUser(null);
          }
        } else {
          setUser(null);
        }
      }
    };

    window.addEventListener("storage", handleStorageChange);

    return () => {
      isMounted = false;
      window.removeEventListener("storage", handleStorageChange);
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
