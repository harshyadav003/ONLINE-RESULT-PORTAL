import mongoose from 'mongoose';
const { Schema } = mongoose;
const userId = { type: Schema.Types.ObjectId, ref: 'User' };

const userSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  rollNo: { type: String, unique: true, sparse: true, uppercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['admin', 'teacher', 'student'], required: true },
  teacher: { ...userId, index: true },
  active: { type: Boolean, default: true },
  changeRequired: { type: Boolean, default: false },
  sessionVersion: { type: Number, default: 0 }
}, { timestamps: true });

const resultSchema = new Schema({
  student: { ...userId, required: true },
  semester: { type: Number, min: 1, max: 12, required: true },
  batch: { type: String, maxlength: 36 },
  pdf: { type: Buffer, required: true, select: false },
  status: { type: String, enum: ['pending', 'returned', 'published'], default: 'pending' },
  uploadedBy: { ...userId, required: true },
  publishedBy: userId,
  publishedAt: Date,
  feedback: { type: String, maxlength: 300 }
}, { timestamps: true });
resultSchema.index({ student: 1, semester: 1 }, { unique: true });
resultSchema.index({ uploadedBy: 1, status: 1 });

export const User = mongoose.model('User', userSchema);
export const Result = mongoose.model('Result', resultSchema);

export async function connect(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 7000 });
  await Promise.all([User.init(), Result.init()]);
}
