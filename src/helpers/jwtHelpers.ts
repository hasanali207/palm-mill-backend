import jwt, { JwtPayload, Secret, SignOptions } from "jsonwebtoken";

export interface AuthPayload extends JwtPayload {
  id: string;
  role: string;
  email?: string;
}

const generateToken = (
  payload: object,
  secret: Secret,
  expiresIn: string | number,
) => {
  return jwt.sign(payload, secret, {
    algorithm: "HS256",
    expiresIn: expiresIn as SignOptions["expiresIn"],
  });
};

const verifyToken = (token: string, secret: Secret): AuthPayload => {
  const decoded = jwt.verify(token, secret);

  if (typeof decoded === "string") {
    throw new Error("Invalid token payload");
  }

  return decoded as AuthPayload;
};

export const jwtHelpers = {
  generateToken,
  verifyToken,
};
