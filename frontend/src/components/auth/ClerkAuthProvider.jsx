import { createContext, useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ClerkProvider } from "@clerk/react";
import { dark } from "@clerk/ui/themes";

const appearance = {
  theme: dark,
  variables: { colorPrimary: "#00E5FF", colorPrimaryForeground: "#0B0D10", colorBackground: "#1A1E27", fontFamily: '"IBM Plex Sans", sans-serif', borderRadius: "6px" },
  captcha: { theme: "dark" },
};

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || "";

// true only when the server has Clerk keys; Clerk components must not render otherwise.
const AuthEnabled = createContext(false);
export const useAuthEnabled = () => useContext(AuthEnabled);

// Starts Clerk from the backend's runtime config, so deploy's live keys need no rebuild.
// Must render inside <BrowserRouter> (see step 3) so Clerk navigates without reloading.
export default function ClerkAuthProvider({ children }) {
  const navigate = useNavigate();
  const [config, setConfig] = useState(null);

  // Sign-in is optional: without keys, without a server or offline, the program opens anyway.
  useEffect(() => {
    let cancelled = false;
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 4000);
    fetch(`${BACKEND_URL}/api/clerk/config`, { signal: ctl.signal })
      .then((r) => r.json())
      .catch(() => ({ enabled: false }))
      .then((cfg) => { clearTimeout(timer); if (!cancelled) setConfig(cfg); });
    return () => { cancelled = true; clearTimeout(timer); ctl.abort(); };
  }, []);

  if (!config) return null;
  if (!config.enabled) return children;
  return (
    <ClerkProvider
      publishableKey={config.publishable_key}
      proxyUrl={config.proxy_url || undefined}
      appearance={appearance}
      telemetry={false}
      routerPush={(to) => navigate(to)}
      routerReplace={(to) => navigate(to, { replace: true })}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/"
      signUpFallbackRedirectUrl="/"
      afterSignOutUrl="/"
    >
      <AuthEnabled.Provider value={true}>{children}</AuthEnabled.Provider>
    </ClerkProvider>
  );
}
