import React from 'react'
import { LegalDocumentLayout, type LegalSection } from '@/components/legal/LegalDocumentLayout'
import { useDocumentMeta } from '@/hooks/useDocumentMeta'

const TERMS_SECTIONS: LegalSection[] = [
  {
    id: 'acceptance',
    title: 'Chấp nhận điều khoản',
    content: (
      <p>
        Khi tạo tài khoản hoặc sử dụng nền tảng <strong>Tasko</strong> tại https://tasko.page, bạn đồng ý tuân thủ các điều khoản dưới đây. Nếu bạn đại diện cho một đội ngũ hoặc tổ chức tạo Workspace, bạn xác nhận mình có thẩm quyền đại diện cho tổ chức đó.
      </p>
    ),
  },
  {
    id: 'account-responsibility',
    title: 'Tài khoản và bảo mật truy cập',
    content: (
      <ul className="list-disc pl-5 space-y-1.5">
        <li>Bạn chịu trách nhiệm bảo mật thông tin đăng nhập (email, mật khẩu) và mọi hoạt động phát sinh từ tài khoản của mình.</li>
        <li>Không chia sẻ tài khoản cho nhiều người dùng chung hoặc sử dụng thông tin giả mạo để đăng ký.</li>
        <li>Thông báo ngay cho chúng tôi qua email tasko3636@gmail.com nếu phát hiện truy cập trái phép.</li>
      </ul>
    ),
  },
  {
    id: 'acceptable-use',
    title: 'Quy định sử dụng hợp lệ',
    content: (
      <ul className="list-disc pl-5 space-y-1.5">
        <li>Không tải lên tệp chứa mã độc, nội dung vi phạm pháp luật hoặc xâm phạm quyền sở hữu trí tuệ của bên thứ ba.</li>
        <li>Không thực hiện hành vi dò quét lỗ hổng, tấn công từ chối dịch vụ (DDoS) hoặc can thiệp trái phép vào hệ thống API và WebSocket của Tasko.</li>
        <li>Quyền sở hữu đối với toàn bộ dữ liệu dự án, task và tài liệu bạn tải lên thuộc về bạn hoặc Workspace của bạn.</li>
      </ul>
    ),
  },
  {
    id: 'service-availability',
    title: 'Tính sẵn sàng và tính năng AI',
    content: (
      <p>
        Tasko nỗ lực duy trì hệ thống vận hành ổn định, tuy nhiên có thể tạm gián đoạn để bảo trì hoặc nâng cấp. Các gợi ý dự án và danh sách task do Trợ lý AI Gemini tạo ra chỉ mang tính hỗ trợ tham khảo; người dùng cần rà soát lại trước khi áp dụng vào kế hoạch thực tế.
      </p>
    ),
  },
]

export function TermsOfServicePage() {
  useDocumentMeta({
    title: 'Điều khoản dịch vụ — Tasko',
    description:
      'Điều khoản sử dụng nền tảng quản lý dự án và công việc Agile Tasko dành cho cá nhân và doanh nghiệp.',
    canonicalPath: '/terms',
  })

  return (
    <LegalDocumentLayout
      title="Điều khoản dịch vụ"
      summary="Các quy định cơ bản về quyền lợi, trách nhiệm của người dùng và phạm vi cung cấp dịch vụ trên nền tảng Tasko."
      updatedAt="15/12/2026"
      sections={TERMS_SECTIONS}
      activeDoc="terms"
    />
  )
}

export default TermsOfServicePage
