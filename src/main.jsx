import React, { useState, useEffect } from "react";
import ReactDOM from "react-dom/client";
import CandidateBoard from "./CandidateBoard.jsx";
import Auth from "./Auth.jsx";
import Admin from "./Admin.jsx";
import Onboarding from "./Onboarding.jsx";
import { supabase } from "./supabase.js";
import { fetchProfile, fetchDefaultProfile, getActiveTrack, setActiveTrack } from "./db.js";
import "./index.css";

// ── Simple hash-based router ─────────────────────────────────────────────────
function useHash() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const handler = () => setHash(window.location.hash);
    window.addEventListener("hashchange", handler);
    return () => window.removeEventListener("hashchange", handler);
  }, []);
  return hash;
}

// ── Root app ─────────────────────────────────────────────────────────────────
function App() {
  const [session, setSession] = useState(undefined); // undefined = loading
  const [isAdmin, setIsAdmin] = useState(false);
  const [profileChecked, setProfileChecked] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [activeProfile, setActiveProfile] = useState("Main"); // active company profile
  const hash = useHash();

  // ── Session listener ───────────────────────────────────────────────────────
  useEffect(() => {
    const checkAndSet = async (session) => {
      if (!session) {
        setSession(null);
        setProfileChecked(false);
        setNeedsOnboarding(false);
        setActiveProfile("Main");
        return;
      }
      // Enforce block: sign out immediately if the account is suspended
      const { data: blocked } = await supabase
        .from("blocked_users")
        .select("user_id")
        .eq("user_id", session.user.id)
        .maybeSingle();
      if (blocked) {
        await supabase.auth.signOut();
        setSession(null);
        alert("Your account has been suspended. Please contact the administrator.");
        return;
      }

      // Restore the company profile the employer was last working in.
      const [savedTrack, companyRow] = await Promise.all([
        getActiveTrack(session.user.id),
        fetchDefaultProfile(session.user.id),
      ]);
      const profile = companyRow?.data ?? (await fetchProfile(session.user.id));
      setActiveProfile(savedTrack ?? companyRow?.profile_name ?? "Main");
      setNeedsOnboarding(!profile?.onboardingComplete);
      setProfileChecked(true);
      setSession(session);
    };

    supabase.auth.getSession().then(({ data: { session } }) => checkAndSet(session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => checkAndSet(session)
    );
    return () => subscription.unsubscribe();
  }, []);

  // ── Admin check ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!session?.user) { setIsAdmin(false); return; }
    supabase
      .from("admin_users")
      .select("user_id")
      .eq("user_id", session.user.id)
      .maybeSingle()
      .then(({ data }) => setIsAdmin(!!data));
  }, [session?.user?.id]);

  const handleLogout = () => {
    supabase.auth.signOut();
    window.location.hash = "";
  };

  // ── Loading ────────────────────────────────────────────────────────────────
  if (session === undefined || (session && !profileChecked)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-200 border-t-indigo-600" />
      </div>
    );
  }

  // ── Not logged in ──────────────────────────────────────────────────────────
  if (!session) return <Auth />;

  // ── Onboarding (new employers / incomplete company profile) ───────────────
  if (needsOnboarding) {
    return (
      <Onboarding
        user={session.user}
        onComplete={() => setNeedsOnboarding(false)}
      />
    );
  }

  // ── Admin panel route ──────────────────────────────────────────────────────
  if (hash === "#admin" && isAdmin) {
    return (
      <Admin
        user={session.user}
        onLogout={handleLogout}
        onBack={() => { window.location.hash = ""; }}
      />
    );
  }

  // ── Main app ───────────────────────────────────────────────────────────────
  return (
    <CandidateBoard
      user={session.user}
      isAdmin={isAdmin}
      onLogout={handleLogout}
      onAdmin={() => { window.location.hash = "admin"; }}
      activeProfile={activeProfile}
      onProfileSwitch={(name) => {
        setActiveProfile(name);
        // Persist so fetch_company_profile.py picks up the right company next run
        setActiveTrack(session.user.id, name);
      }}
    />
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
