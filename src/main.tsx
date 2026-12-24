import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";

const savedTheme = (() => {
  try {
    return window.localStorage.getItem("cpassd-theme");
  } catch {
    return null;
  }
})();

const isDark = savedTheme ? savedTheme === "dark" : true;
document.documentElement.classList.toggle("dark", isDark);
const themeMeta = document.querySelector('meta[name="theme-color"]');
if (themeMeta) {
  themeMeta.setAttribute("content", isDark ? "#121412" : "#FAF9F6");
}

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Offline caching is best-effort if the browser blocks service workers.
    });
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
