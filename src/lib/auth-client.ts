"use client";
import { createAuthClient } from "better-auth/react";

// Klient w przeglądarce woła /api/auth/* na tym samym originie, więc baseURL nie jest potrzebny.
export const authClient = createAuthClient();
