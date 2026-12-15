import React from 'react'
import { LegalDocumentLayout, type LegalSection } from '@/components/legal/LegalDocumentLayout'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'

const PRIVACY_SECTIONS: LegalSection[] = [
  {
    id: 'data-collection',
    title: 'Dữ liệu chúng tôi thu thập',
    content: (
      <>
        <p>
          Khi bạn đăng ký và sử dụng nền tảng quản lý dự án <strong>Tasko</strong> (https://tasko.page), chúng tôi chỉ thu thập những thông tin cần thiết để vận hành tài khoản và không gian làm việc của bạn:
        </p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Thông tin tài khoản:</strong> Họ tên, địa chỉ email, mật khẩu (được băm một chiều trước khi lưu) và ảnh đại diện.
          </li>
          <li>
            <strong>Dữ liệu công việc:</strong> Thông tin Workspace, Dự án, Sprint, Task, bình luận, tệp đính kèm và cấu hình quy trình làm việc do bạn hoặc thành viên trong nhóm tạo.
          </li>
          <li>
            <strong>Dữ liệu kỹ thuật &amp; phiên đăng nhập:</strong> Mã phiên làm việc (Refresh Token dạng cookie HttpOnly) và nhật ký hoạt động cơ bản để duy trì trạng thái đăng nhập an toàn.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'google-oauth',
    title: 'Đăng nhập bằng Google (Google OAuth 2.0)',
    content: (
      <>
        <p>
          Khi bạn chọn tính năng <strong>Đăng nhập / Đăng ký với Google</strong>, Tasko chỉ yêu cầu các quyền truy cập cơ bản (non-sensitive scopes) gồm:
        </p>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">openid</code>,{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">email</code> và{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">profile</code>: dùng để xác minh email chính chủ, tạo hoặc liên kết tài khoản Tasko, và hiển thị họ tên cùng ảnh đại diện của bạn.
          </li>
        </ul>
        <p>
          Tasko <strong>không</strong> yêu cầu quyền đọc Gmail, Google Drive, Danh bạ hay bất kỳ dữ liệu riêng tư nào khác từ tài khoản Google của bạn. Việc sử dụng và truyền tải thông tin nhận được từ Google API tuân thủ đầy đủ{' '}
          <a
            href="https://developers.google.com/terms/api-services-user-data-policy"
            target="_blank"
            rel="noreferrer"
            className="text-indigo-600 font-medium hover:underline"
          >
            Google API Services User Data Policy
          </a>
          , bao gồm các yêu cầu về Giới hạn sử dụng (Limited Use).
        </p>
      </>
    ),
  },
  {
    id: 'data-usage',
    title: 'Mục đích sử dụng dữ liệu',
    content: (
      <ul className="list-disc pl-5 space-y-1.5">
        <li>Xác thực danh tính, phân quyền truy cập (RBAC) theo Workspace và Dự án.</li>
        <li>Đồng bộ bảng công việc, bình luận và thông báo theo thời gian thực qua WebSocket.</li>
        <li>Gửi email xác thực tài khoản, mã OTP khôi phục mật khẩu và thông báo mời tham gia dự án.</li>
        <li>
          Phân tích tài liệu đặc tả khi bạn chủ động sử dụng tính năng <strong>Trợ lý AI Gemini</strong> để đề xuất cấu trúc dự án và danh sách task.
        </li>
      </ul>
    ),
  },
  {
    id: 'third-party-storage',
    title: 'Lưu trữ, bảo mật và bên thứ ba',
    content: (
      <>
        <p>
          Tasko áp dụng các biện pháp bảo mật tiêu chuẩn gồm mã hóa đường truyền HTTPS/TLS, kết nối cơ sở dữ liệu PostgreSQL qua SSL, băm mật khẩu bằng bcrypt và lưu Refresh Token dưới dạng mã băm SHA-256.
        </p>
        <p>
          Chúng tôi <strong>không bán hoặc cho thuê</strong> dữ liệu cá nhân của bạn. Dữ liệu chỉ được xử lý qua các hạ tầng kỹ thuật phục vụ vận hành hệ thống như dịch vụ lưu trữ tệp đính kèm (Cloudinary), dịch vụ gửi email giao dịch (Brevo) và Google Gemini API (chỉ khi bạn tải tài liệu lên để AI phân tích).
        </p>
      </>
    ),
  },
  {
    id: 'user-rights',
    title: 'Quyền kiểm soát và xóa dữ liệu của bạn',
    content: (
      <ul className="list-disc pl-5 space-y-1.5">
        <li>Bạn có thể cập nhật họ tên, ảnh đại diện hoặc đổi mật khẩu trực tiếp trong phần Thiết lập tài khoản.</li>
        <li>
          Bạn có thể thu hồi quyền truy cập của Tasko bất cứ lúc nào tại trang{' '}
          <a
            href="https://myaccount.google.com/permissions"
            target="_blank"
            rel="noreferrer"
            className="text-indigo-600 font-medium hover:underline"
          >
            Quản lý quyền ứng dụng Google
          </a>
          .
        </li>
        <li>
          Để yêu cầu xóa vĩnh viễn tài khoản và toàn bộ dữ liệu liên quan, vui lòng gửi email về{' '}
          <a href="mailto:tasko3636@gmail.com" className="text-indigo-600 font-medium hover:underline">
            tasko3636@gmail.com
          </a>{' '}
          từ địa chỉ email đã đăng ký.
        </li>
      </ul>
    ),
  },
]

export function PrivacyPolicyPage() {
  useDocumentMeta({
    title: 'Chính sách bảo mật — Tasko',
    description:
      'Chính sách bảo mật của Tasko về thu thập, lưu trữ, bảo vệ dữ liệu người dùng và cam kết tuân thủ Google OAuth 2.0 Limited Use.',
    canonicalPath: '/privacy',
  })

  return (
    <LegalDocumentLayout
      title="Chính sách bảo mật"
      summary="Tasko cam kết minh bạch về cách chúng tôi thu thập, sử dụng và bảo vệ thông tin cá nhân cũng như dữ liệu dự án của bạn."
      updatedAt="15/12/2026"
      sections={PRIVACY_SECTIONS}
      activeDoc="privacy"
    />
  )
}

export default PrivacyPolicyPage
