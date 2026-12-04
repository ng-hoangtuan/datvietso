/**
 * Gốc URL của backend, dùng chung cho mọi store và component.
 *
 * MẶC ĐỊNH LÀ CHUỖI RỖNG — nghĩa là gọi API **cùng origin với trang đang mở**.
 * Nhờ vậy không cần cấu hình IP ở bất cứ đâu: máy nào mở trang bằng địa chỉ gì
 * thì request đi về đúng địa chỉ đó.
 *
 *   - Chạy thật trên máy server của khách: backend phục vụ luôn `dist/` nên
 *     frontend và API cùng một cổng, cùng origin.
 *   - Chạy dev: vite chuyển tiếp `/api`, `/uploads`, `/socket.io` sang backend
 *     (xem `proxy` trong vite.config.ts), nên trình duyệt vẫn chỉ thấy một origin.
 *
 * Trước đây hàm này tự ghép `http://<hostname>:5000`. Cách đó chạy được trong
 * mạng LAN nhưng chôn cứng cổng 5000, và vì khác origin với trang nên cookie
 * cổng vào (`dvs_gate`) không được gửi kèm — bật GATE_PASSWORD là mọi API trả 401.
 *
 * Chỉ đặt `VITE_API_URL` khi backend nằm ở TÊN MIỀN KHÁC hẳn, ví dụ:
 *   VITE_API_URL=https://api.datvietso.vn
 */
const resolveApiBase = (): string => {
  const explicit = import.meta.env.VITE_API_URL

  // Để trống (hoặc không khai) = cùng origin. Có giá trị thì tôn trọng tuyệt đối.
  if (explicit !== undefined && String(explicit).trim() !== '')
    return String(explicit).trim().replace(/\/+$/, '')

  return ''
}

export const API_BASE = resolveApiBase()

/** Nối đường dẫn vào gốc API. Truyền path bắt đầu bằng '/'. */
export const apiUrl = (path: string) => `${API_BASE}${path}`

/**
 * Gốc để Socket.IO kết nối. Chuỗi rỗng làm socket.io-client bối rối nên khi
 * cùng origin thì đưa thẳng origin của trang.
 */
export const socketUrl = () => API_BASE || window.location.origin

/** Token đăng nhập đang lưu. Dùng cho những API bắt buộc đăng nhập. */
export function authToken(): string {
  try {
    return localStorage.getItem('dvs_token') || sessionStorage.getItem('dvs_token') || ''
  }
  catch (e) {
    return ''
  }
}

/** Header Authorization, rỗng nếu chưa đăng nhập. */
export function authHeader(): Record<string, string> {
  const t = authToken()

  return t ? { Authorization: `Bearer ${t}` } : {}
}
