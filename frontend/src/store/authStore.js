import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { authAPI } from '../services/api';
import { setViewTenant } from '../utils/modules';

const useAuthStore = create(
  persist(
    (set, get) => ({
      user: null,
      tenant: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,
      error: null,

      login: async (email, password) => {
        setViewTenant('');
        set({ isLoading: true, error: null });
        try {
          const response = await authAPI.login({ email, password });
          const { token, user, tenant, license } = response.data;

          localStorage.setItem('token', token);

          set({
            user,
            tenant,
            token,
            isAuthenticated: true,
            isLoading: false,
          });

          return { success: true, user, tenant, license };
        } catch (error) {
          const message = error.response?.data?.message || 'Login failed';
          set({ error: message, isLoading: false });
          return { success: false, message };
        }
      },

      register: async (data) => {
        set({ isLoading: true, error: null });
        try {
          const response = await authAPI.register(data);
          const { token, user, tenant } = response.data;

          localStorage.setItem('token', token);

          set({
            user,
            tenant,
            token,
            isAuthenticated: true,
            isLoading: false,
          });

          return { success: true };
        } catch (error) {
          const message = error.response?.data?.message || 'Registration failed';
          set({ error: message, isLoading: false });
          return { success: false, message };
        }
      },

      logout: () => {
        const token = localStorage.getItem('token');
        if (token) authAPI.logout(token).catch(() => {}); // usage log; never blocks signing out
        setViewTenant('');
        localStorage.removeItem('token');
        set({
          user: null,
          tenant: null,
          token: null,
          isAuthenticated: false,
        });
      },

      setTenant: (tenant) => set({ tenant }),
      setUser: (user) => set({ user }),

      // Quietly re-reads the signed-in user + company (modules, permissions, role)
      // so changes made by the super admin apply without signing out.
      refreshMe: async () => {
        if (!localStorage.getItem('token')) return;
        try {
          const response = await authAPI.getMe();
          if (response.data?.data) {
            set({ user: response.data.data, tenant: response.data.tenant });
          }
        } catch {
          // network hiccup: keep current data (401 is handled by the api interceptor)
        }
      },

      checkAuth: async () => {
        const token = localStorage.getItem('token');
        if (!token) {
          set({ isAuthenticated: false });
          return;
        }

        try {
          const response = await authAPI.getMe();
          set({
            user: response.data.data,
            tenant: response.data.tenant,
            token,
            isAuthenticated: true,
          });
        } catch (error) {
          localStorage.removeItem('token');
          set({
            user: null,
            tenant: null,
            token: null,
            isAuthenticated: false,
          });
        }
      },

      clearError: () => set({ error: null }),
    }),
    {
      name: 'auth-storage',
      partialize: (state) => ({
        user: state.user,
        tenant: state.tenant,
        // token is stored directly in localStorage (not in auth-storage) for API interceptor
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);

export default useAuthStore;
