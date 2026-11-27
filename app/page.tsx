"use client";

import App from "@/components/App";
import { DialogProvider } from "@/components/Dialogs";

export default function Page() {
  return (
    <DialogProvider>
      <App />
    </DialogProvider>
  );
}
