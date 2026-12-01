import { useCallback, useEffect, useRef } from 'react';
import { useAuth } from '../context/useAuth';
import { ApiError } from '../services/api';

export const GENERIC_ERROR_MESSAGE = 'Algo deu errado. Tente novamente.';
export const PROJECT_NOT_FOUND_MESSAGE = 'Projeto não encontrado.';

export function useApiErrorMessage(): (error: unknown) => string {
  const { logout } = useAuth();

  const logoutRef = useRef(logout);

  useEffect(() => {
    logoutRef.current = logout;
  }, [logout]);

  return useCallback((error: unknown) => {
    if (!(error instanceof ApiError)) return GENERIC_ERROR_MESSAGE;
    if (error.status === 401) {
      void logoutRef.current();
      return 'Sua sessão expirou. Entre novamente.';
    }
    if (error.status === 404) return PROJECT_NOT_FOUND_MESSAGE;
    return error.message || GENERIC_ERROR_MESSAGE;
  }, []);
}
