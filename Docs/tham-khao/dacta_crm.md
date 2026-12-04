1. Bản đặc tả BRD / SRS rút gọn1.1. Mục tiêu & phạm vi kinh doanh (Business Requirements)Bối cảnh & mục tiêu: Xây dựng nền tảng quản trị bán hàng B2B giúp chuẩn hóa quy trình bán hàng như một bộ môn khoa học, đo lường tỷ lệ chuyển đổi qua từng bước phễu, dự báo doanh thu và nhân bản năng lực cho đội ngũ sales,,,.Định vị sản phẩm: Đặt sản phẩm làm trung tâm xuyên suốt hành trình khách hàng và điểm chạm của sales; vận hành theo kiến trúc đa ứng dụng (mở rộng chiều sâu theo từng bài toán và chiều ngang khi bổ sung ứng dụng mới), gồm 4 nhóm chính: Product, Marketing, Sales, Service,,,.Nhóm người dùng & vai trò:Quản trị viên / Chủ doanh nghiệp: Cấu hình hệ thống hợp nhất, chuẩn hóa mô hình B2B, quản trị danh mục sản phẩm và phân quyền,,.Quản lý (Team Lead, Sales Manager, Ban giám đốc): Theo dõi pipeline, deal, account, báo cáo dự báo/hiệu suất theo phân quyền và tư vấn hướng đi cho sales,,.Nhân viên Sales: Tiếp nhận lead, vận hành deal qua pipeline, tương tác khách hàng, cộng tác đa vai trò và cập nhật dữ liệu,,,.Cộng tác viên nội bộ (Giải pháp, Báo giá/Hợp đồng, Admin...): Tham gia xử lý deal theo vai trò và mức quyền được cấp,.Đội ngũ Service / Hỗ trợ: Quản lý hỗ trợ khách hàng, cộng đồng và feedback xoay quanh sản phẩm,.1.2. Tổng hợp yêu cầu chức năng (Functional Requirements)Mã FRPhân hệ / LuồngYêu cầu chức năng cốt lõiMốc thời gianFR-01Thu hút & phân bổ LeadThu lead từ nhiều nguồn (Excel, nhập tay, landing page, API/webhook, quảng cáo/inbox Facebook, app Schedule); áp dụng luật phân bổ tự động (khu vực, vai trò người đăng ký, quy mô nhân sự, sơ đồ tổ chức, năng lực nhận lead); chuyển về danh sách liên hệ hoặc đẩy sang CRM khác / cụm Sales của Base,,,.FR-02Pipeline & dịch chuyển DealTạo nhiều Pipeline theo từng mô hình/sản phẩm B2B; thiết kế các giai đoạn phễu (từ nhu cầu/quảng cáo đến chốt hợp đồng, thanh toán); theo dõi deal và tính tỷ lệ chuyển đổi qua từng bước,,.FR-03Chi tiết Deal & hoạt độngHiển thị/cập nhật giá trị dự kiến, ngành/nhóm ngành, nhu cầu, khu vực, bộ đếm điểm chạm và danh mục chiến lược gắn với Deal; quản lý ghi chú, cuộc họp (kèm ghi chú sau họp), gửi email theo mẫu dùng chung + theo dõi mở/click link báo giá/tài liệu (Base Signal), gọi điện (định hướng ghi âm & phân tích AI), tệp tin và nhật ký,,,,,,.FR-04Cộng tác & phân quyền trên DealGiới hạn sales thường chỉ thấy deal của mình/được mời, trong khi quản lý thấy deal theo phạm vi quản lý; mời không giới hạn cộng tác viên đa vai trò (giải pháp, báo giá/hợp đồng, admin...); phân quyền xem toàn bộ hoặc một phần thông tin trên deal; trao đổi tập trung ngay trên deal,,,,.FR-05Quản trị Account & cây ra quyết địnhXem hồ sơ tổng hợp của tổ chức (nhiều contact, nhiều deal, lịch sử báo giá); gắn vai trò mua hàng/ảnh hưởng cho từng stakeholder và ghi chú thói quen/mối quan hệ để lập sơ đồ cây ra quyết định; kéo/làm giàu dữ liệu tổ chức (định hướng GPT-4),,,,.FR-06Báo cáo & dự báo kinh doanhTheo dõi doanh thu dự kiến (forecast), khách hàng mới theo ngày, deal size trung bình (tổng thể và theo cá nhân), deal mới theo tháng, tỷ lệ chuyển đổi và số lượng hoạt động; tự thiết kế lát cắt báo cáo (định hướng mở rộng lát cắt & AI tạo báo cáo); phân quyền lát cắt/dữ liệu theo vai trò,,,,.FR-07Quản trị sản phẩm (Products)Quản lý catalog sản phẩm, giá bán, tài liệu, tính năng mới và câu chuyện sản phẩm; theo dõi lượt học và tỷ lệ hoàn thành khóa đào tạo sản phẩm; tổng hợp doanh thu, hỗ trợ, feedback, lượt tương tác và truy cập xoay quanh sản phẩm,,,,.,FR-08Setting hợp nhất & chuẩn hóa B2BCấu hình thông tin chủ thể tại một nơi hợp nhất; khai báo và gắn các danh mục chuẩn hóa: đối thủ cạnh tranh, pain point/rào cản, giá trị đề xuất, hồ sơ khách hàng lý tưởng (ICP) và phân khúc tùy biến cho liên hệ/khách hàng để đào tạo và thống kê,,,,,,.1.3. Yêu cầu phi chức năng & lưu ý phạm vi (Non-Functional & Scope Notes)Phân quyền & bảo mật dữ liệu: Kiểm soát truy cập ở cấp độ deal, phạm vi quản lý, vai trò cộng tác viên (xem toàn bộ vs. một phần thông tin) và báo cáo,,.Khả năng mở rộng & tích hợp: Hỗ trợ nhiều nguồn lead/CRM bên ngoài (HubSpot, Pipedrive, Salesforce) và mở rộng thêm ứng dụng/tính năng trên nền tảng,,.Phân định hiện tại vs. định hướng tương lai trong video: Các mục như AI phân tích cuộc gọi (tỷ lệ nói/cao trào), kéo dữ liệu tổ chức qua GPT-4, mở rộng thêm lát cắt báo cáo/AI tạo báo cáo và mở rộng thêm nguồn lead được nêu như định hướng phát triển hoặc tích hợp trong video,,,.2. Cấu trúc ERD chuẩn (Entity-Relationship Diagram)Dưới đây là mô hình thực thể - quan hệ chuẩn hóa bám sát các thực thể và luồng dữ liệu được mô tả trong video:Đoạn mãerDiagram
    USERS ||--o{ LEAD_ASSIGNMENT_RULES : "configs or receives"
    USERS ||--o{ LEADS : "owns"
    USERS ||--o{ DEALS : "owns"
    USERS ||--o{ DEAL_COLLABORATORS : "participates as"
    USERS ||--o{ DEAL_ACTIVITIES : "performs"
    USERS ||--o{ DEAL_COMMENTS : "writes"
    USERS ||--o{ PRODUCT_TRAININGS : "completes"
    USERS ||--o{ SAVED_REPORTS : "owns or views"

    LEADS }o--o| ACCOUNTS : "converts to"
    LEADS }o--o| CONTACTS : "converts to"
    LEADS }o--o| DEALS : "converts to"

    ACCOUNTS ||--o{ CONTACTS : "has stakeholders"
    ACCOUNTS ||--o{ DEALS : "has opportunities"
    ACCOUNTS }o--o| ICP_PROFILES : "matches"
    ACCOUNTS }o--o| SEGMENTS : "classified into"

    CONTACTS }o--o| SEGMENTS : "classified into"
    CONTACTS ||--o{ DEAL_STAKEHOLDERS : "plays role in"

    PIPELINES ||--o{ PIPELINE_STAGES : "contains ordered"
    PIPELINES ||--o{ DEALS : "governs"
    PIPELINE_STAGES ||--o{ DEALS : "current stage"

    PRODUCTS ||--o{ DEAL_PRODUCTS : "quoted or sold in"
    PRODUCTS ||--o{ PRODUCT_TRAININGS : "has courses"
    PRODUCTS ||--o{ PRODUCT_FEEDBACKS : "receives"

    DEALS ||--o{ DEAL_PRODUCTS : "includes"
    DEALS ||--o{ DEAL_STAKEHOLDERS : "maps decision tree"
    DEALS ||--o{ DEAL_COLLABORATORS : "has team"
    DEALS ||--o{ DEAL_ACTIVITIES : "logs touchpoints"
    DEALS ||--o{ DEAL_COMMENTS : "hosts discussion"
    DEALS }o--o{ COMPETITORS : "faces"
    DEALS }o--o{ PAIN_POINTS : "addresses"
    DEALS }o--o{ VALUE_PROPOSITIONS : "proposes"

    DEAL_ACTIVITIES ||--o{ EMAIL_TRACKING_EVENTS : "emits signals"

    USERS {
        string user_id PK
        string full_name
        string role
        string level
        string region
        string team_id
    }

    LEAD_ASSIGNMENT_RULES {
        string rule_id PK
        string criteria_type
        string criteria_value
        string target_group_or_user_id FK
        int allocation_unit
        boolean is_active
    }

    LEADS {
        string lead_id PK
        string source_channel
        string demand
        string company_size
        string region
        string contact_role
        string status
        string assigned_user_id FK
    }

    ACCOUNTS {
        string account_id PK
        string name
        string industry
        string industry_group
        string region
        number annual_revenue
        string company_size
        string icp_id FK
        string segment_id FK
        string enriched_profile_json
    }

    CONTACTS {
        string contact_id PK
        string account_id FK
        string full_name
        string title_or_role
        string email
        string phone
        string interaction_notes
        string segment_id FK
    }

    PIPELINES {
        string pipeline_id PK
        string name
        string business_model_or_product_line
    }

    PIPELINE_STAGES {
        string stage_id PK
        string pipeline_id FK
        string name
        int stage_order
    }

    DEALS {
        string deal_id PK
        string title
        string account_id FK
        string pipeline_id FK
        string current_stage_id FK
        string owner_id FK
        number expected_value
        string status
        datetime created_at
    }

    DEAL_STAKEHOLDERS {
        string deal_stakeholder_id PK
        string deal_id FK
        string contact_id FK
        string decision_role
        string influence_level
        string notes
    }

    DEAL_COLLABORATORS {
        string collaborator_id PK
        string deal_id FK
        string user_id FK
        string collaboration_role
        string data_visibility_scope
    }

    DEAL_ACTIVITIES {
        string activity_id PK
        string deal_id FK
        string user_id FK
        string activity_type
        string summary_or_notes
        string attachment_url
        datetime occurred_at
    }

    EMAIL_TRACKING_EVENTS {
        string event_id PK
        string activity_id FK
        string signal_type
        string target_url
        datetime triggered_at
    }

    DEAL_COMMENTS {
        string comment_id PK
        string deal_id FK
        string user_id FK
        string body
        datetime created_at
    }

    PRODUCTS {
        string product_id PK
        string name
        number base_price
        string description
        string docs_and_updates
        string story
    }

    DEAL_PRODUCTS {
        string deal_product_id PK
        string deal_id FK
        string product_id FK
        int quantity
        number quoted_amount
    }

    PRODUCT_TRAININGS {
        string training_id PK
        string product_id FK
        string user_id FK
        boolean completed
        datetime completed_at
    }

    PRODUCT_FEEDBACKS {
        string feedback_id PK
        string product_id FK
        string account_id FK
        string channel_or_type
        string content
        datetime created_at
    }

    COMPETITORS {
        string competitor_id PK
        string name
        string notes
    }

    PAIN_POINTS {
        string pain_point_id PK
        string name
        string barrier_type
        string description
    }

    VALUE_PROPOSITIONS {
        string value_prop_id PK
        string title
        string description
    }

    ICP_PROFILES {
        string icp_id PK
        string name
        string target_industries
        string description
    }

    SEGMENTS {
        string segment_id PK
        string target_entity
        string name
        string criteria_json
    }

    SAVED_REPORTS {
        string report_id PK
        string name
        string owner_id FK
        string allowed_roles
        string slices_config_json
    }
Giải thích các điểm thiết kế chính trên ERDTách bảng trung gian DEAL_STAKEHOLDERS và DEAL_COLLABORATORS: Một CONTACT có thể tham gia nhiều DEAL với vai trò ra quyết định/ảnh hưởng khác nhau (DEAL_STAKEHOLDERS), còn DEAL_COLLABORATORS tách biệt người tham gia xử lý nội bộ theo vai trò (giải pháp, báo giá/hợp đồng, admin...) và mức độ hiển thị dữ liệu (data_visibility_scope),,.Tách EMAIL_TRACKING_EVENTS khỏi DEAL_ACTIVITIES: Cho phép ghi nhận nhiều sự kiện tín hiệu (Base Signal) như mở email hoặc click đường dẫn báo giá/tài liệu trên cùng một email đã gửi,.Nhóm bảng danh mục chuẩn hóa (COMPETITORS, PAIN_POINTS, VALUE_PROPOSITIONS, ICP_PROFILES, SEGMENTS): Phản ánh khu vực Setting hợp nhất để vừa chuẩn hóa thông tin khi tạo/cập nhật Deal hoặc Account, vừa phục vụ thống kê tỷ lệ thắng/thua, rào cản và phân khúc về sau,,,.Kết nối đa điểm chạm vào PRODUCTS: Liên kết PRODUCTS với thương vụ/báo giá (DEAL_PRODUCTS), đào tạo nội bộ (PRODUCT_TRAININGS) và phản hồi/hỗ trợ (PRODUCT_FEEDBACKS) để phục vụ bài toán quản trị vòng đời và sức khỏe sản phẩm,,.