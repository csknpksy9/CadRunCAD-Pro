import "@/App.css";
import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import { SignIn, SignUp } from "@clerk/react";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import Workspace from "@/pages/Workspace";
import NativePage from "@/pages/NativePage";

const AuthPage = ({ children }) => (
  <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-[#0B0D10] p-4">
    <Link to="/" className="text-[13px] font-semibold text-[#E6EDF3]" data-testid="auth-back-link">← OpenCAD <span className="text-[#00E5FF]">Pro</span></Link>
    {children}
  </div>
);

function App() {
  return (
    <BrowserRouter>
      <ClerkAuthProvider>
        <Routes>
          <Route path="/" element={<Workspace />} />
          <Route path="/native" element={<NativePage />} />
          <Route path="/sign-in/*" element={<AuthPage><SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" withSignUp /></AuthPage>} />
          <Route path="/sign-up/*" element={<AuthPage><SignUp routing="path" path="/sign-up" signInUrl="/sign-in" /></AuthPage>} />
        </Routes>
      </ClerkAuthProvider>
    </BrowserRouter>
  );
}

export default App;
