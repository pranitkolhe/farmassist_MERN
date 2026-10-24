export interface SessionUser {
  _id: string;
  name: string;
}

export const isLoggedIn = (): boolean => {
  const token = localStorage.getItem("token");
  if (!token || token === "null" || token === "undefined") return false;
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    return !payload.exp || payload.exp * 1000 > Date.now();
  } catch {
    return false;
  }
};

export const saveSession = (token: string, user?: SessionUser) => {
  localStorage.setItem("token", token);
  if (user) {
    localStorage.setItem("userId", user._id);
    localStorage.setItem("userName", user.name);
  }
};

export const clearSession = () => {
  localStorage.removeItem("token");
  localStorage.removeItem("userId");
  localStorage.removeItem("userName");
};

export const getUserName = () => localStorage.getItem("userName") || "Farmer";

/** Route to open after login, based on the server's redirect hint */
export const routeForRedirect = (redirect?: string) => {
  if (redirect === "CHANGE_PASSWORD") return "/change-password";
  if (redirect === "PROFILE_SETUP" || redirect === "PROFILE") return "/profile?setup=1";
  return "/home";
};
