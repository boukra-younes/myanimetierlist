import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import PublicPage from "./components/PublicPage.jsx";
import "./styles.css";

const shared = /^\/s\/([^/]*)\/?$/.exec(window.location.pathname);

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    {shared ? <PublicPage id={shared[1]} /> : <App />}
  </React.StrictMode>
);
