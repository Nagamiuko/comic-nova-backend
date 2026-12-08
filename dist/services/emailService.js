"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendEmailVerification = sendEmailVerification;
exports.sendPasswordReset = sendPasswordReset;
// @/services/emailService.ts
const nodemailer_1 = __importDefault(require("nodemailer"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const transporter = nodemailer_1.default.createTransport({
    service: "gmail",
    auth: {
        user: process.env.SMTP_EMAIL,
        pass: process.env.SMTP_PASS,
    },
});
async function sendEmailVerification(email, token) {
    const filePath = path_1.default.join(__dirname, "..", "..", "public", "verify-email.html");
    const html = fs_1.default
        .readFileSync(filePath, "utf8")
        .replace("{{username}}", "ผู้ใช้งาน")
        .replace("{{verifyUrl}}", `${(process.env.CLIENT_URL || "").replace(/\/$/, "")}/verify-email?token=${encodeURIComponent(token)}`);
    await transporter.sendMail({
        from: `"ComicNova" <${process.env.SMTP_EMAIL}>`,
        to: email,
        subject: "ยืนยันอีเมลของคุณ",
        html,
    });
}
async function sendPasswordReset(email, token) {
    const resetUrl = `${(process.env.CLIENT_URL || "").replace(/\/$/, "")}/reset-password?token=${encodeURIComponent(token)}`;
    await transporter.sendMail({
        from: `"ComicNova" <${process.env.SMTP_EMAIL}>`,
        to: email,
        subject: "รีเซ็ตรหัสผ่าน ComicNova",
        text: `เปิดลิงก์นี้เพื่อเปลี่ยนรหัสผ่าน (ลิงก์หมดอายุใน 1 ชั่วโมง): ${resetUrl}`,
        html: `<p>มีคำขอเปลี่ยนรหัสผ่านบัญชี ComicNova ของคุณ</p><p><a href="${resetUrl}">เปลี่ยนรหัสผ่าน</a></p><p>ลิงก์นี้ใช้ได้ 1 ชั่วโมง</p>`,
    });
}
