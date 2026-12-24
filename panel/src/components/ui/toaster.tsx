"use client";
import { Toaster as Sonner } from "sonner";

export const Toaster = () => (
  <Sonner theme="dark" position="bottom-right" toastOptions={{ style: { background: "var(--color-yuzey-2)", border: "1px solid var(--color-cizgi)", color: "var(--color-murekkep)", fontFamily: "var(--font-sans)", borderRadius: 8 } }} />
);
