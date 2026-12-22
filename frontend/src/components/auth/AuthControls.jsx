// The parts of the UI that need Clerk. Each renders nothing (or a notice) when sign-in is not configured.
import { useEffect } from "react";
import { Show, SignIn, SignInButton, SignUp, UserButton, useAuth } from "@clerk/react";
import { runtime } from "@/cad/store";
import { Icon } from "@/components/cad/Icon";
import { useAuthEnabled } from "./ClerkAuthProvider";

const ClerkBridge = () => {
  const { getToken, isSignedIn } = useAuth();
  useEffect(() => { runtime.authEnabled = true; runtime.getToken = getToken; runtime.signedIn = !!isSignedIn; }, [getToken, isSignedIn]);
  return null;
};
export const AuthBridge = () => (useAuthEnabled() ? <ClerkBridge /> : null);

export const AuthButtons = () => {
  if (!useAuthEnabled()) return null;
  return (
    <>
      <Show when="signed-out">
        <SignInButton>
          <button data-testid="google-signin-btn" className="flex h-[22px] items-center gap-1 rounded border border-[#3E485C] px-2 text-[11px] hover:border-[#00E5FF] hover:text-[#00E5FF]">
            <Icon name="LogIn" size={13} /> Google ile giriş
          </button>
        </SignInButton>
      </Show>
      <Show when="signed-in"><div data-testid="user-button"><UserButton /></div></Show>
    </>
  );
};

const NotConfigured = () => <p className="text-[13px] text-[#8C97A7]">Bu kurulumda oturum açma etkin değil.</p>;
export const SignInPage = () => (useAuthEnabled() ? <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp /> : <NotConfigured />);
export const SignUpPage = () => (useAuthEnabled() ? <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" /> : <NotConfigured />);
