// アプリ用・ショートカット用のトークンを作る（48文字のランダムな英数字）
import { randomBytes } from 'node:crypto';
const make = () => randomBytes(36).toString('base64url');
console.log(`APP_TOKEN=${make()}`);
console.log(`SHORTCUT_TOKEN=${make()}`);
