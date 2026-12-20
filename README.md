# ระบบสมัครทุนการศึกษาออนไลน์ (Scholarship Application System)

โครงสร้างโปรเจกต์พร้อมอัปโหลดขึ้น GitHub และ Deploy บน Cloud (Cloudflare Pages + Render + TiDB Cloud)

## โครงสร้างไฟล์
- `backend/` : ระบบหลังบ้าน Node.js + Express + MySQL2 (TiDB Cloud) + JWT + Multer
- `frontend/` : หน้าเว็บไซต์ HTML + Tailwind CSS (รองรับ 3 ภาษา: ไทย, อังกฤษ, จีน)

## บัญชีผู้ดูแลระบบเริ่มต้น (Admin Demo)
- **Username:** `admin`
- **Password:** `admin1234`

## การตั้งค่าก่อนใช้งานจริง
1. นำโฟลเดอร์นี้ขึ้น **GitHub**
2. สร้างฐานข้อมูลฟรีบน **TiDB Cloud** (Serverless) และคัดลอกค่าเชื่อมต่อ (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`)
3. สร้าง Web Service บน **Render** (ตั้ง Root Directory เป็น `backend`, Build: `npm install`, Start: `npm start`) และใส่ Environment Variables จากข้อ 2
4. นำ URL ที่ได้จาก Render ไปแก้ในไฟล์ `frontend/index.html` ตรงบรรทัด `const API_URL = '...';`
5. นำโฟลเดอร์ `frontend` ไป Deploy บน **Cloudflare Pages**
