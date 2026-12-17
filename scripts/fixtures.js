import bcrypt from 'bcryptjs';
import { readFile } from 'node:fs/promises';
import { User, Result } from '../server/models.js';

export const samplePdf = (rollNo, sem) =>
  readFile(new URL('../samples/' + rollNo + '-sem' + sem + '.pdf', import.meta.url));

export async function seedDemo({ includeSecondStudent = false } = {}) {
  if (await User.exists({}) || await Result.exists({})) {
    console.log('Existing data found. Skipping demo accounts and marksheets.');
    return;
  }
  const add = async (role, name, email, extra = {}) => User.create({
    name, email, role, ...extra, passwordHash: await bcrypt.hash('DemoPass123!', 12)
  });
  const admin = await add('admin', 'Demo Admin', 'admin@demo.test');
  const teacher = await add('teacher', 'Demo Teacher', 'teacher@demo.test');
  const student = await add('student', 'DEMO STUDENT 1', 'student@demo.test', {
    rollNo: 'DEMO001', teacher: teacher.id
  });
  const second = includeSecondStudent && await add('student', 'DEMO STUDENT 2', 'student2@demo.test', {
    rollNo: 'DEMO002', teacher: teacher.id
  });
  for (const [semester, date] of [
    [1, '2025-01-12'], [2, '2025-06-20'], [3, '2026-01-08']
  ]) {
    await Result.create({
      student: student.id, semester, pdf: await samplePdf(student.rollNo, semester),
      status: 'published', uploadedBy: teacher.id, publishedBy: admin.id, publishedAt: new Date(date)
    });
  }
  if (second) await Result.create({
    student: second.id, semester: 1,
    pdf: await samplePdf(second.rollNo, 1), uploadedBy: teacher.id
  });
  console.log('Fictional demo accounts and marksheets created. See README.md for logins.');
}
