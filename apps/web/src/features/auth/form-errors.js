/**
 * Gắn lỗi 422 của server vào đúng ô nhập. Trả `true` nếu mọi lỗi đều đã có chỗ hiển thị,
 * ngược lại nơi gọi phải hiện thông báo chung.
 */
export function applyFieldErrors(error, setError, fields) {
  const details = Array.isArray(error?.details) ? error.details : [];
  const known = details.filter((item) => fields.includes(item.field));
  known.forEach((item, index) => setError(item.field, { message: item.message }, { shouldFocus: index === 0 }));
  return details.length > 0 && known.length === details.length;
}
