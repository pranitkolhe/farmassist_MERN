import axios from "axios";
import { clearSession } from "../utils/auth";

interface ApiErrorShape {
  message?: string;
  config?: { url?: string };
  response?: { status?: number; data?: { message?: string; error?: string } };
}

const API = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
});

API.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");

  if (token) {
    config.headers = config.headers ?? {};
    (config.headers as Record<string, string>).Authorization = `Bearer ${token}`;
  }

  return config;
});

// An expired/invalid token sends the user back to login instead of leaving pages half-broken
API.interceptors.response.use(
  (response) => response,
  (error: ApiErrorShape) => {
    const status = error?.response?.status;
    const url: string = error?.config?.url || "";
    if (status === 401 && localStorage.getItem("token") && !url.startsWith("/auth/")) {
      clearSession();
      if (!window.location.pathname.startsWith("/login")) {
        window.location.assign("/login?expired=1");
      }
    }
    return Promise.reject(error);
  }
);

/** Human-readable message from an API error */
export const apiError = (error: unknown, fallback = "Something went wrong. Please try again."): string => {
  const err = error as ApiErrorShape;
  if (!err?.response) {
    return err?.message === "Network Error" ? "Cannot reach the server. Check that the backend is running." : fallback;
  }
  const data = err.response.data;
  return data?.message || data?.error || fallback;
};

export default API;
