import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";

// Wszystkie endpointy Better Auth (/api/auth/sign-in/email, /api/auth/reset-password itd.) w jednym catch-all.
// Handler tworzymy przy żądaniu, nie przy imporcie: auth() potrzebuje sekretów z env.
export const GET = (req: Request) => toNextJsHandler(auth()).GET(req);
export const POST = (req: Request) => toNextJsHandler(auth()).POST(req);
