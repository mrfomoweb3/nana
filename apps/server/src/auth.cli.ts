/** Entry for Better Auth's CLI only (`auth generate`). Not used at runtime. */
import pino from "pino";
import { loadEnv } from "@nana/config";
import { createDb } from "@nana/db";
import { makeAuth } from "./auth.js";

const env = loadEnv();
export const auth = makeAuth(env, createDb(env.DATABASE_URL).db, pino({ level: "silent" }));
