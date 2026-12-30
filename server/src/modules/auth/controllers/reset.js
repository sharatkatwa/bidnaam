import { createHash, randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import bcrypt from "bcryptjs";
import nodemailer from "nodemailer";
import User from "../../../models/user.model.js";
import { env, isProduction } from "../../../config/env.js";

const digest = token => createHash("sha256").update(token).digest("hex");
const lifetime = 15 * 60_000;

export async function requestReset(req, res) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  const local = !isProduction && process.argv.includes("--local-db") && !SMTP_HOST;
  if (!local && (!SMTP_HOST || !SMTP_FROM || (isProduction && !process.env.CLIENT_URL))) {
    return res.status(503).json({ message: "Password reset email is not configured." });
  }
  const token = randomBytes(32).toString("hex");
  const resetHash = digest(token);
  const user = await User.findOneAndUpdate({
    email: req.body.email, isActive: true,
    $or: [{ resetExpires: null }, { resetExpires: { $lt: new Date(Date.now() + lifetime - 60000) } }],
  }, { $set: { resetHash, resetExpires: new Date(Date.now() + lifetime) } });
  if (user) {
    const origin = env.CLIENT_URL;
    const url = new URL("/reset-password", origin);
    url.hash = token;
    try {
      if (local) {
        await mkdir(".local-mail", { recursive: true, mode: 0o700 });
        await writeFile(".local-mail/" + user._id + ".txt", url.href, { mode: 0o600 });
      } else {
        const port = Number(SMTP_PORT || 587);
        const mailer = nodemailer.createTransport({
          host: SMTP_HOST, port, secure: port === 465, requireTLS: true,
          auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
          connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 8000,
        });
        await mailer.sendMail({ from: SMTP_FROM, to: user.email, subject: "Reset your BidArena password",
          text: "Open this link within 15 minutes to reset your password. " + url.href });
      }
    } catch {
      await User.updateOne({ _id: user._id, resetHash }, { $unset: { resetHash: 1, resetExpires: 1 } });
      console.error("Password reset delivery failed. Check mail settings.");
    }
  }
  res.json({ local });
}

export async function resetPassword(req, res) {
  const password = await bcrypt.hash(req.body.password, 10);
  const user = await User.findOneAndUpdate({
    resetHash: digest(req.body.token), resetExpires: { $gt: new Date() }, isActive: true,
  }, { $set: { password }, $inc: { sessionVersion: 1 }, $unset: { resetHash: 1, resetExpires: 1 } });
  if (!user) return res.status(400).json({ message: "Invalid or expired link." });
  for (const socket of req.app.get("io").sockets.sockets.values()) {
    if (socket.user?._id === String(user._id)) socket.disconnect(true);
  }
  res.json({ success: true });
}
