// @/services/emailService.ts
import nodemailer from "nodemailer";
import fs from "fs";

import path from "path";

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.SMTP_EMAIL,
    pass: process.env.SMTP_PASS,
  },
});

export async function sendEmailVerification(email: string, token: string) {
  const filePath = path.join(
    __dirname,
    "..",
    "..",
    "public",
    "verify-email.html"
  );
  const html = fs
    .readFileSync(filePath, "utf8")
    .replace("{{username}}", "ผู้ใช้งาน")
    .replace(
      "{{verifyUrl}}",
      `${(process.env.CLIENT_URL || "").replace(/\/$/, "")}/verify-email?token=${encodeURIComponent(token)}`
    );

  await transporter.sendMail({
    from: `"ComicNova" <${process.env.SMTP_EMAIL}>`,
    to: email,
    subject: "ยืนยันอีเมลของคุณ",
    html,
  });
}

export async function sendPasswordReset(email: string, token: string) {
  const resetUrl = `${(process.env.CLIENT_URL || "").replace(/\/$/, "")}/reset-password?token=${encodeURIComponent(token)}`;
  await transporter.sendMail({
    from: `"ComicNova" <${process.env.SMTP_EMAIL}>`,
    to: email,
    subject: "รีเซ็ตรหัสผ่าน ComicNova",
    text: `เปิดลิงก์นี้เพื่อเปลี่ยนรหัสผ่าน (ลิงก์หมดอายุใน 1 ชั่วโมง): ${resetUrl}`,
    html: `<p>มีคำขอเปลี่ยนรหัสผ่านบัญชี ComicNova ของคุณ</p><p><a href="${resetUrl}">เปลี่ยนรหัสผ่าน</a></p><p>ลิงก์นี้ใช้ได้ 1 ชั่วโมง</p>`,
  });
}
