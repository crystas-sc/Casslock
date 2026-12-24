import { useEffect, useState } from "react";

export function useTheme() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem("cpassd-theme");
      return saved ? saved === "dark" : true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute("content", isDark ? "#121412" : "#FAF9F6");
    }
    try {
      window.localStorage.setItem("cpassd-theme", isDark ? "dark" : "light");
    } catch {
      /* ignore storage errors */
    }
  }, [isDark]);

  return { isDark, toggleTheme: () => setIsDark(prev => !prev) };
}
