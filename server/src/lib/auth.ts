import { jwtVerify, SignJWT } from "jose";
import { env } from "../env";

const secret = new TextEncoder().encode(env.JWT_SECRET);

export async function hashPassword(password: string) {
  return Bun.password.hash(`${password}${env.PASSWORD_PEPPER}`, {
    algorithm: "argon2id",
  });
}

export async function verifyPassword(password: string, hash: string) {
  return Bun.password.verify(`${password}${env.PASSWORD_PEPPER}`, hash);
}

export async function signAccessToken(userId: string, expiresIn = "12h") {
  return new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(secret);
}

export async function verifyAccessToken(token: string) {
  const result = await jwtVerify(token, secret);
  return String(result.payload.sub);
}
