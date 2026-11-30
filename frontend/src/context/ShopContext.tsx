import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, getCurrentUserId, setCurrentUserId as persistUserId } from '../lib/api';
import type { Category, User } from '../lib/types';

interface ShopContextValue {
  users: User[];
  currentUser: User | null;
  categories: Category[];
  cartCount: number;
  usersLoading: boolean;
  setCurrentUser: (user: User) => void;
  refreshCart: () => Promise<void>;
  refreshCategories: () => Promise<void>;
}

const ShopContext = createContext<ShopContextValue | null>(null);

export function ShopProvider({ children }: { children: ReactNode }) {
  const [users, setUsers] = useState<User[]>([]);
  const [currentUser, setUser] = useState<User | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [cartCount, setCartCount] = useState(0);
  const [usersLoading, setUsersLoading] = useState(true);

  const refreshCart = useCallback(async () => {
    try {
      const cart = await api.get<{ item_count: number }>('/cart');
      setCartCount(cart.item_count);
    } catch {
      setCartCount(0);
    }
  }, []);

  const refreshCategories = useCallback(async () => {
    try {
      const response = await api.get<{ items: Category[] }>('/categories');
      setCategories(response.items);
    } catch {
      setCategories([]);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([api.get<{ items: User[] }>('/users'), api.get<{ items: Category[] }>('/categories')])
      .then(([usersResponse, categoriesResponse]) => {
        if (!active) return;
        const loadedUsers = usersResponse.items;
        setUsers(loadedUsers);
        const stored = getCurrentUserId();
        const resolved =
          loadedUsers.find((user) => user.id === stored) ?? loadedUsers[0] ?? null;
        setUser(resolved);
        if (resolved) persistUserId(resolved.id);
        setCategories(categoriesResponse.items);
      })
      .catch((error) => console.error('Failed to load shop identity', error))
      .finally(() => {
        if (active) setUsersLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (currentUser) {
      void refreshCart();
    } else {
      setCartCount(0);
    }
  }, [currentUser, refreshCart]);

  const setCurrentUser = useCallback(
    (user: User) => {
      setUser(user);
      persistUserId(user.id);
      window.dispatchEvent(new CustomEvent('lab:user-changed', { detail: user.id }));
    },
    [],
  );

  const value = useMemo(
    () => ({
      users,
      currentUser,
      categories,
      cartCount,
      usersLoading,
      setCurrentUser,
      refreshCart,
      refreshCategories,
    }),
    [
      users,
      currentUser,
      categories,
      cartCount,
      usersLoading,
      setCurrentUser,
      refreshCart,
      refreshCategories,
    ],
  );

  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

export function useShop(): ShopContextValue {
  const context = useContext(ShopContext);
  if (!context) throw new Error('useShop must be used inside ShopProvider');
  return context;
}
