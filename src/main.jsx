import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import PublicPage from "./components/PublicPage.jsx";
import ProfilePage from "./components/ProfilePage.jsx";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import "./styles.css";

const shared = /^\/s\/([^/]*)\/?$/.exec(window.location.pathname);

const profile = /^\/u\/([^/]*)\/?$/.exec(window.location.pathname);

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary>
      {shared ? <PublicPage id={shared[1]} /> : profile ? <ProfilePage name={profile[1]} /> : <App />}
    </ErrorBoundary>
  </React.StrictMode>
);
