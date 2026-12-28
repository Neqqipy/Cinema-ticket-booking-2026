const AVATAR_SIZE = 256;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const AVATAR_FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Cắt ảnh thành hình vuông ở giữa, thu nhỏ còn 256px và nén JPEG ngay trên máy người dùng (khoảng 10-30 KB). */
export async function toAvatarDataUrl(file) {
  if (!AVATAR_FILE_TYPES.includes(file.type)) throw new Error('Chỉ nhận ảnh JPG, PNG hoặc WebP.');
  if (file.size > MAX_FILE_BYTES) throw new Error('Ảnh quá lớn, vui lòng chọn ảnh dưới 10 MB.');

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('Không đọc được ảnh này, vui lòng chọn ảnh khác.');
  }
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = AVATAR_SIZE;
    canvas.height = AVATAR_SIZE;
    const context = canvas.getContext('2d');
    // JPEG không có nền trong suốt; không tô trắng thì vùng trong suốt của PNG sẽ thành màu đen.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
    context.imageSmoothingQuality = 'high';
    const left = (bitmap.width - side) / 2;
    const top = (bitmap.height - side) / 2;
    context.drawImage(bitmap, left, top, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    bitmap.close();
  }
}
