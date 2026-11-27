TÀI LIỆU ĐẶC TẢ MODULE CRM & KANBAN PIPELINEPhiên bản tài liệu: v1.0Phạm vi: Nghiệp vụ CRM cốt lõi, luồng xử lý, ràng buộc logic, áp dụng Kanban và thiết kế cơ sở dữ liệu quan hệ (PostgreSQL).1. Tổng quan & Mục tiêu nghiệp vụModule CRM (Customer Relationship Management) quản lý toàn bộ vòng đời khách hàng từ lúc tiếp nhận thông tin tiềm năng (Lead), sàng lọc và chuyển đổi thành khách hàng/người liên hệ/cơ hội (Account, Contact, Deal), theo dõi tiến độ trên phễu bán hàng (Sales Pipeline), đến khi chốt đơn (Won / Lost) và ghi nhận lịch sử chăm sóc (Activity).Mục tiêu cốt lõi của module:Chuẩn hóa quy trình bán hàng, tránh thất thoát Lead và bỏ sót lịch chăm sóc.Trực quan hóa tiến độ cơ hội kinh doanh thông qua bảng Kanban theo thời gian thực.Đảm bảo toàn vẹn dữ liệu, kiểm soát trạng thái và phân quyền rõ ràng.2. Kiến trúc thực thể & Nghiệp vụ cốt lõiThực thểVai trò nghiệp vụQuan hệ chínhLeadKhách hàng tiềm năng thô từ form web, marketing, import hoặc nhập tay; chưa xác thực nhu cầu rõ ràng.Khi đạt chuẩn sẽ chuyển đổi (Convert) sang Account, Contact, Deal.AccountTổ chức/doanh nghiệp hoặc khách hàng chính thức (lưu mã số thuế, ngành nghề, trạng thái PROSPECT / CUSTOMER).Có nhiều Contact, nhiều Deal, nhiều Activity.ContactCá nhân làm việc trực tiếp (người mua hàng, kế toán, quản lý), có thể đánh dấu liên hệ chính (is_primary).Thuộc Account (nếu có); gắn với Deal và Activity.Pipeline & StagePhễu bán hàng và các cột giai đoạn (ví dụ: Tiếp nhận → Tư vấn → Báo giá → Đàm phán → Won / Lost), kèm % xác suất và điều kiện chuyển cột (gate_rules).Một Pipeline có nhiều Stage; một Stage chứa nhiều Deal.DealCơ hội bán hàng có giá trị tiền tệ cụ thể, chạy qua các Stage của Pipeline.Thuộc Pipeline, Stage, Account; có 1 contact chính và nhiều Activity.ActivityLịch sử và kế hoạch tương tác (CALL, EMAIL, MEETING, TASK, NOTE) gắn với Lead, Account hoặc Deal.Gắn tối thiểu 1 trong 3 đối tượng: Lead, Account, Deal.3. Luồng xử lý (Workflows)3.1. Luồng chuyển đổi Lead thành Deal (Core Sales Flow)Tiếp nhận (NEW): Lead được tạo từ API/form, import file hoặc nhập tay; gán owner_id (thủ công, round-robin hoặc theo quy tắc).Tiếp cận & Sàng lọc: Sales liên hệ, ghi log Activity.Không đạt nhu cầu/sai dữ liệu → chuyển sang DISQUALIFIED kèm disqualified_reason.Đạt chuẩn → chuyển sang QUALIFIED.Chuyển đổi (Convert Lead): Thực hiện trong một transaction:Tạo mới hoặc liên kết Account hiện có.Tạo Contact.Tạo Deal ở giai đoạn đầu tiên (display_order = 1) của Pipeline.Đánh dấu Lead is_converted = true, status = 'CONVERTED' và khóa chỉnh sửa trực tiếp như Lead thông thường.Đi qua Pipeline & Đóng Deal:Sales cập nhật Stage, giá trị, chăm sóc khách hàng.WON: Chốt thành công → cập nhật actual_close_date, đổi Account.account_type thành CUSTOMER (nếu đang là PROSPECT), kích hoạt nghiệp vụ đơn hàng/hợp đồng (nếu có).LOST: Thất bại → bắt buộc ghi nhận lý do thua (lost_reason_note / lost_reason_id).3.2. Luồng nhập dữ liệu hàng loạt (Import Lead / Contact)Tải file mẫu (.xlsx / .csv) và upload.Validate định dạng file, ánh xạ cột và kiểm tra từng dòng dữ liệu.Trả về tổng kết số dòng thành công, số dòng lỗi và chi tiết nguyên nhân lỗi để người dùng sửa lại.4. Ràng buộc logic & Toàn vẹn dữ liệu (Constraints)4.1. Chống trùng lặp & Chuẩn hóa dữ liệuChuẩn hóa trước khi lưu/kiểm tra: email chuyển về chữ thường và cắt khoảng trắng (trim); phone chuẩn hóa định dạng đầu số và loại bỏ ký tự phân cách.Kiểm tra trùng: Kiểm tra trùng email hoặc phone trên các bản ghi Lead đang mở (deleted_at IS NULL AND is_converted = FALSE), và kiểm tra trùng tax_code trên crm_accounts đang hoạt động.Giá trị & Thời gian: amount của Deal phải lớn hơn hoặc bằng 0 (nếu có danh sách sản phẩm chi tiết thì đồng bộ theo tổng thành tiền). Mọi mốc thời gian lưu TIMESTAMPTZ (UTC) ở backend và hiển thị theo múi giờ người dùng (ví dụ GMT+7 / Asia/Ho_Chi_Minh).4.2. Máy trạng thái & Quy tắc chuyển đổi (State Machine)Chống Convert lặp: Lead đã is_converted = true không được phép convert lại.Stage Gate: Khi chuyển Deal sang Stage mới, kiểm tra gate_rules của cột đích (ví dụ: yêu cầu có primary_contact_id, amount > 0 hoặc expected_close_date). Nếu vi phạm, từ chối cập nhật và trả thông báo lỗi rõ ràng.Đóng Deal (WON / LOST): LOST bắt buộc có lý do thua. Deal đã đóng hạn chế kéo ngược tùy tiện nếu không có quyền phù hợp; mọi lần đổi cột đều ghi vào crm_deal_stage_histories kèm duration_seconds ở cột trước đó.Soft Delete: Dùng deleted_at thay vì xóa cứng (DELETE) với các bản ghi đã có lịch sử giao dịch hoặc tương tác để bảo toàn dữ liệu và báo cáo.4.3. Phân quyền & OwnershipKiểm soát truy cập theo owner_id, vai trò/nhóm quản lý và quyền chia sẻ.Khi chuyển giao (reassign) Account hoặc Deal cho người phụ trách mới, cần quy định rõ cách xử lý các Activity đang mở để tránh thất lạc công việc.5. Hướng triển khai Kanban trong CRMKanban phù hợp nhất cho 3 phân hệ, ưu tiên triển khai Deal Pipeline trước:Kanban Deal Pipeline (Ưu tiên cao nhất):Cột: Các Stage của một Pipeline (có bộ lọc chọn Pipeline).Thẻ: Tên Deal, tên Account/Contact, giá trị amount, expected_close_date, owner_id, cảnh báo Deal nằm quá lâu ở cột (rotting_days so với stage_entered_at).Header cột: Hiển thị số lượng Deal, tổng giá trị (SUM(amount)) và doanh thu kỳ vọng (SUM(amount * probability / 100)).Hành động khi thả thẻ: Kéo vào cột LOST mở modal nhập lý do thua; kéo vào cột WON gợi ý tạo hợp đồng/đơn hàng.Kanban Lead Qualification:Cột: Các trạng thái xử lý Lead (New → Contacted → Qualified → Disqualified).Thẻ: Tên, số điện thoại, nguồn Lead, thời gian chờ xử lý.Hành động khi thả thẻ: Kéo sang QUALIFIED có thể mở nhanh luồng Convert Lead.Kanban CRM Activities / Tasks:Cột: Theo tiến độ hoặc khung thời gian (Quá hạn → Hôm nay → Tuần này → Hoàn thành).Thẻ: Loại hoạt động, tiêu đề, bản ghi CRM liên quan (Lead / Account / Deal).Hành động khi thả thẻ: Kéo sang COMPLETED cho phép nhập nhanh kết quả (outcome) và đặt lịch kế tiếp.Lưu ý kỹ thuật cho KanbanSắp xếp thứ tự (position): Lưu chuỗi LexoRank (hoặc số thực chia khoảng) để khi kéo chèn giữa 2 thẻ chỉ cần cập nhật bản ghi được di chuyển thay vì đánh lại chỉ số toàn bộ cột.Phân trang theo cột & Optimistic UI: Tải từng phần (ví dụ 15–20 thẻ/cột), cập nhật UI ngay khi thả thẻ và tự động rollback kèm thông báo nếu API trả lỗi validation (422).6. Thiết kế Database Schema (PostgreSQL DDL)SQL-- 1. Khách hàng tiềm năng (Lead)
CREATE TABLE crm_leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) UNIQUE NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(150),
    phone VARCHAR(30),
    company_name VARCHAR(200),
    job_title VARCHAR(100),
    source VARCHAR(50),
    status VARCHAR(30) NOT NULL DEFAULT 'NEW', -- NEW, CONTACTED, QUALIFIED, DISQUALIFIED, CONVERTED
    disqualified_reason TEXT,

    position VARCHAR(50) NOT NULL DEFAULT '0|hzzzzz:',

    owner_id UUID NOT NULL,
    is_converted BOOLEAN NOT NULL DEFAULT FALSE,
    converted_at TIMESTAMPTZ,
    converted_account_id UUID,
    converted_contact_id UUID,
    converted_deal_id UUID,

    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_leads_email_active ON crm_leads(email)
    WHERE deleted_at IS NULL AND is_converted = FALSE;
CREATE INDEX idx_leads_phone_active ON crm_leads(phone)
    WHERE deleted_at IS NULL AND is_converted = FALSE;
CREATE INDEX idx_leads_kanban ON crm_leads(status, position)
    WHERE deleted_at IS NULL;


-- 2. Khách hàng / Tổ chức (Account)
CREATE TABLE crm_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(200) NOT NULL,
    tax_code VARCHAR(50),
    account_type VARCHAR(30) NOT NULL DEFAULT 'PROSPECT', -- PROSPECT, CUSTOMER, PARTNER
    industry VARCHAR(100),
    phone VARCHAR(30),
    email VARCHAR(150),
    website VARCHAR(255),
    address TEXT,

    owner_id UUID NOT NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX idx_accounts_tax_code ON crm_accounts(tax_code)
    WHERE tax_code IS NOT NULL AND deleted_at IS NULL;


-- 3. Người liên hệ (Contact)
CREATE TABLE crm_contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID REFERENCES crm_accounts(id) ON DELETE RESTRICT,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(150),
    phone VARCHAR(30),
    job_title VARCHAR(100),
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,

    owner_id UUID NOT NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_contacts_account ON crm_contacts(account_id)
    WHERE deleted_at IS NULL;


-- 4. Phễu bán hàng (Pipeline)
CREATE TABLE crm_pipelines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    description TEXT,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- 5. Giai đoạn / Cột Kanban (Pipeline Stages)
CREATE TABLE crm_pipeline_stages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pipeline_id UUID NOT NULL REFERENCES crm_pipelines(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    color VARCHAR(20) DEFAULT '#3B82F6',
    display_order INT NOT NULL,
    probability INT NOT NULL DEFAULT 0 CHECK (probability >= 0 AND probability <= 100),

    stage_type VARCHAR(20) NOT NULL DEFAULT 'OPEN', -- OPEN, WON, LOST
    rotting_days INT DEFAULT 7,
    gate_rules JSONB NOT NULL DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(pipeline_id, display_order)
);


-- 6. Cơ hội bán hàng (Deal)
CREATE TABLE crm_deals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) UNIQUE NOT NULL,
    title VARCHAR(200) NOT NULL,

    pipeline_id UUID NOT NULL REFERENCES crm_pipelines(id),
    stage_id UUID NOT NULL REFERENCES crm_pipeline_stages(id),
    account_id UUID NOT NULL REFERENCES crm_accounts(id) ON DELETE RESTRICT,
    primary_contact_id UUID REFERENCES crm_contacts(id) ON DELETE SET NULL,

    amount DECIMAL(18, 2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
    currency VARCHAR(10) NOT NULL DEFAULT 'VND',
    expected_close_date DATE,
    actual_close_date TIMESTAMPTZ,

    status VARCHAR(20) NOT NULL DEFAULT 'OPEN', -- OPEN, WON, LOST
    lost_reason_id UUID,
    lost_reason_note TEXT,

    position VARCHAR(50) NOT NULL DEFAULT '0|hzzzzz:',
    stage_entered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    owner_id UUID NOT NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_deals_kanban_board ON crm_deals(pipeline_id, stage_id, position)
    WHERE deleted_at IS NULL;
CREATE INDEX idx_deals_owner ON crm_deals(owner_id)
    WHERE deleted_at IS NULL;


-- 7. Sản phẩm/dịch vụ gắn với Deal
CREATE TABLE crm_deal_products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deal_id UUID NOT NULL REFERENCES crm_deals(id) ON DELETE CASCADE,
    product_id UUID NOT NULL,
    product_name VARCHAR(200) NOT NULL,
    quantity DECIMAL(12, 2) NOT NULL CHECK (quantity > 0),
    unit_price DECIMAL(18, 2) NOT NULL CHECK (unit_price >= 0),
    discount_amount DECIMAL(18, 2) NOT NULL DEFAULT 0,
    total_price DECIMAL(18, 2) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- 8. Hoạt động chăm sóc / Nhắc việc (Activity)
CREATE TABLE crm_activities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    activity_type VARCHAR(30) NOT NULL, -- CALL, EMAIL, MEETING, TASK, NOTE
    subject VARCHAR(255) NOT NULL,
    description TEXT,

    lead_id UUID REFERENCES crm_leads(id) ON DELETE CASCADE,
    account_id UUID REFERENCES crm_accounts(id) ON DELETE CASCADE,
    deal_id UUID REFERENCES crm_deals(id) ON DELETE CASCADE,
    contact_id UUID REFERENCES crm_contacts(id) ON DELETE SET NULL,

    due_date TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    status VARCHAR(20) NOT NULL DEFAULT 'TODO', -- TODO, IN_PROGRESS, COMPLETED, CANCELLED
    position VARCHAR(50) NOT NULL DEFAULT '0|hzzzzz:',
    outcome TEXT,

    owner_id UUID NOT NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ,

    CONSTRAINT chk_activity_target CHECK (
        lead_id IS NOT NULL OR account_id IS NOT NULL OR deal_id IS NOT NULL
    )
);

CREATE INDEX idx_activities_deal ON crm_activities(deal_id, status)
    WHERE deleted_at IS NULL;
CREATE INDEX idx_activities_owner_due ON crm_activities(owner_id, status, due_date)
    WHERE deleted_at IS NULL;


-- 9. Lịch sử chuyển Stage trên Kanban
CREATE TABLE crm_deal_stage_histories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deal_id UUID NOT NULL REFERENCES crm_deals(id) ON DELETE CASCADE,
    from_stage_id UUID REFERENCES crm_pipeline_stages(id),
    to_stage_id UUID NOT NULL REFERENCES crm_pipeline_stages(id),
    duration_seconds BIGINT,
    changed_by UUID NOT NULL,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);