import { createContext } from "react";

export interface User {
  user_id: number | string | null;
  username: string;
  email: string;
  is_guest?: boolean;
  phone?: string | null;
  dob?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  is_active?: boolean;
}

export interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  setUserSession: (user: User) => void;
  clearUserSession: () => void;
  logout: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
}

export const USER_STORAGE_KEY = "openworld_user";

export const AuthContext = createContext<AuthContextType | undefined>(undefined);
