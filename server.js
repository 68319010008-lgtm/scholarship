const express = require('express');
const mysql = require('mysql2/promise');
const multer = require('multer');
const cors = require('cors');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static('uploads'));

const JWT_SECRET = process.env.JWT_SECRET || 'scholarship_super_secret_key_2026';

if (!fs.existsSync('./uploads')) {
  fs.mkdirSync('./uploads');
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'uploads/'),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
});
const upload = multer({ storage });

// เชื่อมต่อฐานข้อมูล TiDB Cloud (MySQL Compatible)
const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT || 4000,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'test',
  ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
  waitForConnections: true,
  connectionLimit: 10
});

// สร้างตารางและข้อมูลเริ่มต้นอัตโนมัติ
const initDB = async () => {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        student_id VARCHAR(50) UNIQUE NOT NULL,
        full_name VARCHAR(100) NOT NULL,
        password VARCHAR(255) NOT NULL,
        role VARCHAR(20) DEFAULT 'student',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS scholarships (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(150) NOT NULL,
        amount VARCHAR(50) DEFAULT '-',
        min_gpa DECIMAL(3,2) DEFAULT 0.00,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS applications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        full_name VARCHAR(100) NOT NULL,
        student_id VARCHAR(20) NOT NULL,
        gpa DECIMAL(3,2) NOT NULL,
        scholarship_type VARCHAR(150) NOT NULL,
        document_path VARCHAR(255),
        status VARCHAR(20) DEFAULT 'Pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // สร้างบัญชี Admin เริ่มต้น
    const [adminCheck] = await pool.query("SELECT * FROM users WHERE student_id = 'admin'");
    if (adminCheck.length === 0) {
      const hashedPass = await bcrypt.hash('admin1234', 10);
      await pool.query(
        "INSERT INTO users (student_id, full_name, password, role) VALUES (?, ?, ?, ?)",
        ['admin', 'System Administrator', hashedPass, 'admin']
      );
    }

    // สร้างรายการทุนเริ่มต้น
    const [scholCheck] = await pool.query("SELECT * FROM scholarships");
    if (scholCheck.length === 0) {
      await pool.query(`
        INSERT INTO scholarships (name, amount, min_gpa) VALUES 
        ('ทุนเรียนดี (Academic Excellence)', '20,000 บาท', 3.50),
        ('ทุนขาดแคลนทุนทรัพย์ (Financial Need)', '15,000 บาท', 2.00),
        ('ทุนความสามารถพิเศษ (Special Talent)', '15,000 บาท', 2.50)
      `);
    }
    console.log("TiDB Cloud tables & default data ready!");
  } catch (err) {
    console.error("DB Init Error:", err);
  }
};
initDB();

const authenticate = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader) return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อน' });
  const token = authHeader.split(' ')[1];
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    res.status(401).json({ error: 'Session หมดอายุ กรุณาเข้าสู่ระบบใหม่' });
  }
};

// สมัครสมาชิก
app.post('/api/register', async (req, res) => {
  try {
    const { student_id, full_name, password } = req.body;
    const hashedPassword = await bcrypt.hash(password, 10);
    await pool.query(
      "INSERT INTO users (student_id, full_name, password, role) VALUES (?, ?, ?, 'student')",
      [student_id, full_name, hashedPassword]
    );
    res.status(201).json({ message: 'สมัครสมาชิกสำเร็จ!' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'รหัสนักศึกษานี้ถูกลงทะเบียนแล้ว' });
    res.status(500).json({ error: err.message });
  }
});

// เข้าสู่ระบบ
app.post('/api/login', async (req, res) => {
  try {
    const { student_id, password } = req.body;
    const [rows] = await pool.query("SELECT * FROM users WHERE student_id = ?", [student_id]);
    if (rows.length === 0) return res.status(400).json({ error: 'ไม่พบรหัสผู้ใช้งานนี้' });

    const user = rows[0];
    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) return res.status(400).json({ error: 'รหัสผ่านไม่ถูกต้อง' });

    const token = jwt.sign(
      { id: user.id, student_id: user.student_id, full_name: user.full_name, role: user.role },
      JWT_SECRET,
      { expiresIn: '1d' }
    );

    res.json({
      token,
      user: { student_id: user.student_id, full_name: user.full_name, role: user.role }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// จัดการรายการทุน
app.get('/api/scholarships', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM scholarships ORDER BY id ASC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/scholarships', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'เฉพาะผู้ดูแลระบบเท่านั้น' });
  try {
    const { name, amount, min_gpa } = req.body;
    const [result] = await pool.query(
      'INSERT INTO scholarships (name, amount, min_gpa) VALUES (?, ?, ?)',
      [name, amount || '-', min_gpa || 0]
    );
    res.status(201).json({ id: result.insertId, name, amount, min_gpa });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/scholarships/:id', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'เฉพาะผู้ดูแลระบบเท่านั้น' });
  try {
    await pool.query('DELETE FROM scholarships WHERE id = ?', [req.params.id]);
    res.json({ message: 'ลบรายการทุนเรียบร้อย' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// จัดการใบสมัคร
app.post('/api/apply', authenticate, upload.single('document'), async (req, res) => {
  try {
    const { gpa, scholarship_type } = req.body;
    const { full_name, student_id } = req.user;
    const document_path = req.file ? req.file.path.replace(/\\/g, '/') : null;

    const [result] = await pool.query(
      `INSERT INTO applications (full_name, student_id, gpa, scholarship_type, document_path) VALUES (?, ?, ?, ?, ?)`,
      [full_name, student_id, gpa, scholarship_type, document_path]
    );
    res.status(201).json({ message: 'ส่งใบสมัครเรียบร้อยแล้ว!', id: result.insertId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/applications', authenticate, async (req, res) => {
  try {
    let rows;
    if (req.user.role === 'admin') {
      [rows] = await pool.query('SELECT * FROM applications ORDER BY created_at DESC');
    } else {
      [rows] = await pool.query('SELECT * FROM applications WHERE student_id = ? ORDER BY created_at DESC', [req.user.student_id]);
    }
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/applications/:id/status', authenticate, async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'เฉพาะผู้ดูแลระบบเท่านั้น' });
  try {
    const { status } = req.body;
    await pool.query('UPDATE applications SET status = ? WHERE id = ?', [status, req.params.id]);
    res.json({ message: 'อัปเดตสถานะเรียบร้อย' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Backend running on port ${PORT}`));
