"use client";

import { useEffect } from "react";

declare global {
  interface Window {
    google?: { translate?: { TranslateElement: new (options: Record<string, unknown>, elementId: string) => unknown } };
    googleTranslateElementInit?: () => void;
  }
}

export function AutomaticTranslator() {
  useEffect(() => {
    // Browser preference is more reliable than an IP-derived country: many
    // countries have multiple official languages. Google Translate receives
    // the language code here and falls back to English if it cannot translate.
    const preferredLanguage = navigator.languages?.[0] || navigator.language || "en";
    const detectedLanguage = preferredLanguage.split("-")[0].toLowerCase();
    document.documentElement.lang = preferredLanguage;
    if (detectedLanguage !== "en") document.cookie = `googtrans=/en/${detectedLanguage}; path=/; max-age=31536000; SameSite=Lax`;

    window.googleTranslateElementInit = () => {
      if (!window.google?.translate?.TranslateElement) return;
      new window.google.translate.TranslateElement({ pageLanguage: "en", autoDisplay: false, layout: 0 }, "site-language-selector");
      const selector = document.querySelector<HTMLSelectElement>("#site-language-selector select");
      if (selector && detectedLanguage !== "en" && selector.value !== detectedLanguage) {
        selector.value = detectedLanguage;
        selector.dispatchEvent(new Event("change"));
      }
    };

    if (window.google?.translate?.TranslateElement) window.googleTranslateElementInit();
    else if (!document.getElementById("google-translate-script")) {
      const script = document.createElement("script");
      script.id = "google-translate-script";
      script.src = "https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit";
      script.async = true;
      document.head.appendChild(script);
    }
  }, []);

  return <div id="site-language-selector" className="site-language-selector" aria-hidden="true" />;
}
