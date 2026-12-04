<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useCrmStore } from '@/stores/useCrmStore'

interface OrgNode {
  id: string
  kind: 'PERSON' | 'UNIT' | 'VACANT'
  contactId?: string | null
  parentId?: string | null
  x: number
  y: number
  initials?: string
  avatarColor?: string
  title: string
  subtitle?: string
  roleBadge?: string
  roleTone?: 'decision' | 'influencer' | 'budget'
}

interface StickyNote {
  id: string
  targetNodeId?: string | null
  x: number
  y: number
  text: string
  tone: 'yellow' | 'mint'
}

interface RelationEdge {
  id: string
  fromId: string
  toId: string
  label: string
  color: string
  curveOffset?: number
}

const props = defineProps<{
  account: any
  contacts: any[]
  activities: any[]
}>()

const emit = defineEmits<{
  (e: 'saved'): void
  (e: 'add-contact'): void
}>()

const crm = useCrmStore()

// Kích thước chuẩn của mỗi thẻ Node trên canvas (đồng bộ chính xác với SVG Overlay)
const NODE_W = 248
const NODE_H_PERSON = 104
const NODE_H_UNIT = 88
const getNodeH = (n: OrgNode) => (n.kind === 'PERSON' ? NODE_H_PERSON : NODE_H_UNIT)

// Trạng thái giao diện chuẩn Docs/tham-khao/relationship.md
const chartSubTab = ref<'ORG_CHART' | 'ACTIVITIES'>('ORG_CHART')
const showChartOnly = ref(false)
const isEditMode = ref(true)
const showGrid = ref(true)
const isFullscreen = ref(false)
const showAllContacts = ref(false)
const highlightedNodeId = ref<string | null>(null)
const collapsedIds = ref<Set<string>>(new Set())
const isSaving = ref(false)

// Pan & Zoom canvas
const zoom = ref(1)
const pan = ref({ x: 30, y: 20 })
const panMode = ref(false)
const isPanning = ref(false)
const panStart = ref({ x: 0, y: 0, ox: 0, oy: 0 })

// Kéo thả từng Node / Sticky Note theo tọa độ thực (SVG cập nhật realtime!)
const dragTarget = ref<{ type: 'node' | 'note'; id: string; startMouseX: number; startMouseY: number; origX: number; origY: number } | null>(null)

// Dữ liệu sơ đồ làm việc cục bộ
const nodes = ref<OrgNode[]>([])
const stickyNotes = ref<StickyNote[]>([])
const edges = ref<RelationEdge[]>([])
const vacantPositions = ref<Array<{ id: string; title: string; status: string; nodeId?: string | null }>>([])
const units = ref<Array<{ id: string; name: string; subtitle?: string; nodeId?: string | null }>>([])

// Dialog thêm mới (Vị trí đang tuyển, Phòng ban, Ghi chú dán, Mũi tên quan hệ, Sửa node)
const vacantDialog = ref(false)
const vacantForm = ref({ title: '', status: 'Đang tuyển', parentId: '' })

const unitDialog = ref(false)
const unitForm = ref({ name: '', subtitle: '', parentId: '' })

const noteDialog = ref(false)
const noteForm = ref({ text: '', tone: 'yellow' as 'yellow' | 'mint', targetNodeId: '' })

const edgeDialog = ref(false)
const edgeForm = ref({ fromId: '', toId: '', label: 'Kiểm tra đáp ứng', color: '#0D9488', curveOffset: -40 })

const editNodeDialog = ref(false)
const editingNode = ref<OrgNode | null>(null)

const toast = ref({ show: false, text: '', color: 'success' })
const notify = (text: string, color = 'success') => {
  toast.value = { show: true, text, color }
}

const initialsOf = (name: string) => {
  const parts = String(name || 'KH').trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  return String(name || 'KH').slice(0, 2).toUpperCase()
}

const syncFromProps = () => {
  const tree = props.account?.decisionTree || {}
  nodes.value = JSON.parse(JSON.stringify(tree.nodes || []))
  stickyNotes.value = JSON.parse(JSON.stringify(tree.stickyNotes || []))
  edges.value = JSON.parse(JSON.stringify(tree.edges || []))
  vacantPositions.value = JSON.parse(JSON.stringify(tree.vacantPositions || []))
  units.value = JSON.parse(JSON.stringify(tree.units || []))
}

watch(() => props.account, syncFromProps, { immediate: true, deep: true })

// Tính các node đang hiển thị (tôn trọng trạng thái thu gọn nhánh con)
const isHiddenByAncestor = (node: OrgNode): boolean => {
  let pid = node.parentId
  let guard = 0
  while (pid && guard < 15) {
    if (collapsedIds.value.has(pid)) return true
    const parent = nodes.value.find(n => n.id === pid)
    pid = parent?.parentId || null
    guard += 1
  }
  return false
}

const visibleNodes = computed(() => nodes.value.filter(n => !isHiddenByAncestor(n)))
const visibleNodeMap = computed(() => Object.fromEntries(visibleNodes.value.map(n => [n.id, n])))

const childCountOf = (nodeId: string) => nodes.value.filter(n => n.parentId === nodeId).length

const toggleCollapse = (nodeId: string) => {
  const next = new Set(collapsedIds.value)
  if (next.has(nodeId)) next.delete(nodeId)
  else next.add(nodeId)
  collapsedIds.value = next
}

// 1. Tính đường nối phân cấp trực giao (Hierarchy orthogonal elbow paths) từ đáy cha -> đỉnh con
const hierarchyPaths = computed(() => {
  const list: Array<{ id: string; d: string }> = []
  for (const child of visibleNodes.value) {
    if (!child.parentId) continue
    const parent = visibleNodeMap.value[child.parentId]
    if (!parent) continue
    const x1 = parent.x + NODE_W / 2
    const y1 = parent.y + getNodeH(parent)
    const x2 = child.x + NODE_W / 2
    const y2 = child.y
    const midY = y1 + Math.max(22, (y2 - y1) / 2)
    list.push({
      id: `h-${parent.id}-${child.id}`,
      d: `M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}`,
    })
  }
  return list
})

// 2. Tính đường mũi tên nét đứt + vị trí nhãn pill (không bao giờ đè lên chữ trên thẻ!)
const relationshipArrows = computed(() => {
  const out: Array<{ id: string; d: string; color: string; label: string; labelX: number; labelY: number; markerId: string }> = []
  for (const e of edges.value) {
    const a = visibleNodeMap.value[e.fromId]
    const b = visibleNodeMap.value[e.toId]
    if (!a || !b) continue

    const ah = getNodeH(a)
    const bh = getNodeH(b)
    const offset = Number(e.curveOffset ?? -40)

    // Neo điểm đầu/cuối tại biên ngoài thẻ để đường vẽ không cắt ngang chữ
    let x1: number
    let y1: number
    let x2: number
    let y2: number
    let cx: number
    let cy: number

    if (offset > 50) {
      // Vòng cung phía dưới 2 thẻ (VD: "Chịu trách nhiệm hợp đồng công nghệ")
      x1 = a.x + NODE_W / 2
      y1 = a.y + ah
      x2 = b.x + NODE_W / 2
      y2 = b.y + bh
      cx = (x1 + x2) / 2
      cy = Math.max(y1, y2) + offset
    }
    else {
      // Nối ngang có độ cong nhẹ phía trên giữa 2 thẻ (VD: "Kiểm tra đáp ứng")
      const aRight = a.x < b.x
      x1 = aRight ? a.x + NODE_W : a.x
      y1 = a.y + ah * 0.48
      x2 = aRight ? b.x : b.x + NODE_W
      y2 = b.y + bh * 0.48
      cx = (x1 + x2) / 2
      cy = Math.min(y1, y2) + offset
    }

    // Điểm giữa chính xác trên đường cong Quadratic Bezier tại t = 0.5
    const labelX = 0.25 * x1 + 0.5 * cx + 0.25 * x2
    const labelY = 0.25 * y1 + 0.5 * cy + 0.25 * y2

    const markerId = e.color === '#6D28D9' ? 'arrow-purple' : e.color === '#0D9488' ? 'arrow-teal' : 'arrow-slate'
    out.push({
      id: e.id,
      d: `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`,
      color: e.color || '#0D9488',
      label: e.label,
      labelX,
      labelY,
      markerId,
    })
  }
  return out
})

// 3. Đường chấm nối mờ giữa Sticky Note và Node gắn kèm
const noteLinks = computed(() => {
  const out: Array<{ id: string; x1: number; y1: number; x2: number; y2: number; color: string }> = []
  for (const note of stickyNotes.value) {
    if (!note.targetNodeId) continue
    const n = visibleNodeMap.value[note.targetNodeId]
    if (!n) continue
    const x1 = note.x >= n.x ? n.x + NODE_W : n.x
    const y1 = n.y + getNodeH(n) / 2
    const x2 = note.x >= n.x ? note.x : note.x + 210
    const y2 = note.y + 24
    out.push({ id: `nl-${note.id}`, x1, y1, x2, y2, color: note.tone === 'mint' ? '#22C55E' : '#EAB308' })
  }
  return out
})

// Kéo thả Node / Note và Pan canvas
const onCanvasMouseDown = (ev: MouseEvent) => {
  if ((ev.target as HTMLElement).closest('.org-card, .sticky-card, .canvas-controls')) return
  isPanning.value = true
  panStart.value = { x: ev.clientX, y: ev.clientY, ox: pan.value.x, oy: pan.value.y }
}

const onItemMouseDown = (type: 'node' | 'note', item: { id: string; x: number; y: number }, ev: MouseEvent) => {
  if (panMode.value || !isEditMode.value) return
  ev.stopPropagation()
  dragTarget.value = { type, id: item.id, startMouseX: ev.clientX, startMouseY: ev.clientY, origX: item.x, origY: item.y }
}

const onCanvasMouseMove = (ev: MouseEvent) => {
  if (dragTarget.value) {
    const dx = (ev.clientX - dragTarget.value.startMouseX) / zoom.value
    const dy = (ev.clientY - dragTarget.value.startMouseY) / zoom.value
    const nx = Math.max(12, Math.round(dragTarget.value.origX + dx))
    const ny = Math.max(12, Math.round(dragTarget.value.origY + dy))
    if (dragTarget.value.type === 'node') {
      const target = nodes.value.find(n => n.id === dragTarget.value!.id)
      if (target) { target.x = nx; target.y = ny }
    }
    else {
      const target = stickyNotes.value.find(n => n.id === dragTarget.value!.id)
      if (target) { target.x = nx; target.y = ny }
    }
    return
  }
  if (isPanning.value) {
    pan.value = {
      x: panStart.value.ox + (ev.clientX - panStart.value.x),
      y: panStart.value.oy + (ev.clientY - panStart.value.y),
    }
  }
}

const onCanvasMouseUp = () => {
  dragTarget.value = null
  isPanning.value = false
}

const zoomIn = () => { zoom.value = Math.min(1.5, Number((zoom.value + 0.1).toFixed(2))) }
const zoomOut = () => { zoom.value = Math.max(0.55, Number((zoom.value - 0.1).toFixed(2))) }
const resetView = () => { zoom.value = 1; pan.value = { x: 30, y: 20 } }

// Định vị & highlight 1 node từ cột danh mục bên trái
const locateNode = (nodeId?: string | null, contactId?: string) => {
  const found = nodes.value.find(n => (nodeId && n.id === nodeId) || (contactId && n.contactId === contactId))
  if (!found) {
    notify('Mục này chưa được đưa lên sơ đồ — bấm dấu "+" để thêm ngay!', 'info')
    return
  }
  highlightedNodeId.value = found.id
  pan.value = { x: Math.max(-found.x + 280, -600), y: Math.max(-found.y + 120, -400) }
  setTimeout(() => { if (highlightedNodeId.value === found.id) highlightedNodeId.value = null }, 2200)
}

// Thêm Contact / Vacant / Unit lên bảng sơ đồ từ cột trái
const addContactToChart = (c: any) => {
  const existing = nodes.value.find(n => n.contactId === c.id)
  if (existing) return locateNode(existing.id)
  const parent = nodes.value.find(n => n.kind === 'UNIT') || nodes.value[0]
  const newNode: OrgNode = {
    id: `node-c-${Date.now()}`,
    kind: 'PERSON',
    contactId: c.id,
    parentId: parent?.id || null,
    x: 160 + (nodes.value.length % 3) * 280,
    y: 550,
    initials: initialsOf(c.fullName),
    avatarColor: '#0EA5E9',
    title: c.fullName,
    subtitle: c.titleOrRole || 'Liên hệ',
    roleBadge: c.decisionRole === 'PRIMARY_DECISION_MAKER' ? 'Người ra quyết định' : 'Người có ảnh hưởng',
    roleTone: c.decisionRole === 'PRIMARY_DECISION_MAKER' ? 'decision' : 'influencer',
  }
  nodes.value.push(newNode)
  isEditMode.value = true
  locateNode(newNode.id)
  notify(`Đã đưa "${c.fullName}" lên bảng sơ đồ!`)
}

const addVacantToChart = (v: any) => {
  if (v.nodeId && nodes.value.some(n => n.id === v.nodeId)) return locateNode(v.nodeId)
  const parent = nodes.value.find(n => n.kind === 'UNIT') || nodes.value[0]
  const id = `node-v-${Date.now()}`
  nodes.value.push({
    id,
    kind: 'VACANT',
    parentId: parent?.id || null,
    x: 80 + (nodes.value.length % 3) * 290,
    y: 555,
    title: v.title,
    subtitle: 'Vị trí đang tuyển (Hiring)',
  })
  v.nodeId = id
  isEditMode.value = true
  locateNode(id)
}

const addUnitToChart = (u: any) => {
  if (u.nodeId && nodes.value.some(n => n.id === u.nodeId)) return locateNode(u.nodeId)
  const parent = nodes.value[1] || nodes.value[0]
  const id = `node-u-${Date.now()}`
  nodes.value.push({
    id,
    kind: 'UNIT',
    parentId: parent?.id || null,
    x: 100 + (nodes.value.length % 3) * 320,
    y: 385,
    title: u.name.toUpperCase(),
    subtitle: u.subtitle || 'Đơn vị trực thuộc',
  })
  u.nodeId = id
  isEditMode.value = true
  locateNode(id)
}

// Tạo mới từ các nút "Thêm" ở cột trái & menu Thao tác
const createVacant = () => {
  if (!vacantForm.value.title.trim()) return
  const id = `node-v-${Date.now()}`
  const vacId = `vac-${Date.now()}`
  vacantPositions.value.push({ id: vacId, title: vacantForm.value.title.trim(), status: vacantForm.value.status, nodeId: id })
  nodes.value.push({
    id,
    kind: 'VACANT',
    parentId: vacantForm.value.parentId || nodes.value[0]?.id || null,
    x: 240,
    y: 555,
    title: vacantForm.value.title.trim(),
    subtitle: `${vacantForm.value.status} (Hiring)`,
  })
  vacantDialog.value = false
  vacantForm.value = { title: '', status: 'Đang tuyển', parentId: '' }
}

const createUnit = () => {
  if (!unitForm.value.name.trim()) return
  const id = `node-u-${Date.now()}`
  units.value.push({ id: `u-${Date.now()}`, name: unitForm.value.name.trim(), subtitle: unitForm.value.subtitle.trim(), nodeId: id })
  nodes.value.push({
    id,
    kind: 'UNIT',
    parentId: unitForm.value.parentId || nodes.value[0]?.id || null,
    x: 420,
    y: 385,
    title: unitForm.value.name.trim().toUpperCase(),
    subtitle: unitForm.value.subtitle.trim() || 'Đơn vị / Phòng ban',
  })
  unitDialog.value = false
  unitForm.value = { name: '', subtitle: '', parentId: '' }
}

const createStickyNote = () => {
  if (!noteForm.value.text.trim()) return
  const target = nodes.value.find(n => n.id === noteForm.value.targetNodeId)
  stickyNotes.value.push({
    id: `note-${Date.now()}`,
    targetNodeId: target?.id || null,
    x: target ? target.x + NODE_W + 28 : 680,
    y: target ? target.y + 8 : 120,
    text: noteForm.value.text.trim(),
    tone: noteForm.value.tone,
  })
  noteDialog.value = false
  noteForm.value = { text: '', tone: 'yellow', targetNodeId: '' }
}

const createEdge = () => {
  if (!edgeForm.value.fromId || !edgeForm.value.toId || !edgeForm.value.label.trim()) {
    return notify('Vui lòng chọn 2 thẻ và nhập nhãn mối quan hệ', 'warning')
  }
  if (edgeForm.value.fromId === edgeForm.value.toId) {
    return notify('Thẻ nguồn và thẻ đích phải khác nhau', 'warning')
  }
  edges.value.push({ id: `edge-${Date.now()}`, ...edgeForm.value })
  edgeDialog.value = false
}

const removeNode = (id: string) => {
  nodes.value = nodes.value
    .filter(n => n.id !== id)
    .map(n => (n.parentId === id ? { ...n, parentId: null } : n))
  edges.value = edges.value.filter(e => e.fromId !== id && e.toId !== id)
  stickyNotes.value = stickyNotes.value.filter(s => s.targetNodeId !== id)
  vacantPositions.value = vacantPositions.value.map(v => (v.nodeId === id ? { ...v, nodeId: null } : v))
  units.value = units.value.map(u => (u.nodeId === id ? { ...u, nodeId: null } : u))
}

const removeNote = (id: string) => {
  stickyNotes.value = stickyNotes.value.filter(s => s.id !== id)
}

const removeEdge = (id: string) => {
  edges.value = edges.value.filter(e => e.id !== id)
}

const openEditNode = (n: OrgNode) => {
  editingNode.value = { ...n }
  editNodeDialog.value = true
}

const applyEditNode = () => {
  if (!editingNode.value) return
  const idx = nodes.value.findIndex(n => n.id === editingNode.value!.id)
  if (idx >= 0) nodes.value[idx] = { ...editingNode.value }
  editNodeDialog.value = false
}

const autoLayout = () => {
  const roots = nodes.value.filter(n => !n.parentId || !nodes.value.some(p => p.id === n.parentId))
  const byParent: Record<string, OrgNode[]> = {}
  for (const n of nodes.value) {
    const pid = n.parentId || '__ROOT__'
    if (!byParent[pid]) byParent[pid] = []
    byParent[pid].push(n)
  }
  const place = (list: OrgNode[], depth: number, startX: number) => {
    const stepX = 320
    list.forEach((node, idx) => {
      node.x = startX + idx * stepX
      node.y = 36 + depth * 172
      const kids = byParent[node.id] || []
      if (kids.length) place(kids, depth + 1, Math.max(40, node.x - ((kids.length - 1) * stepX) / 2))
    })
  }
  place(roots, 0, 390)
  resetView()
  notify('Đã căn chỉnh lại bố cục sơ đồ tự động!')
}

const saveOrgChart = async (exitEdit = false) => {
  if (!props.account?.id) return
  isSaving.value = true
  try {
    await crm.apiSend('PUT', `/accounts/${props.account.id}/decision-tree`, {
      decisionTree: {
        nodes: nodes.value,
        stickyNotes: stickyNotes.value,
        edges: edges.value,
        vacantPositions: vacantPositions.value,
        units: units.value,
      },
    })
    if (exitEdit) isEditMode.value = false
    notify('Đã lưu Sơ đồ cấu trúc & Cây ra quyết định!')
    emit('saved')
  }
  catch (err: any) {
    notify(err.message || 'Lỗi lưu sơ đồ', 'error')
  }
  finally {
    isSaving.value = false
  }
}

const visibleContactsSidebar = computed(() => (showAllContacts.value ? props.contacts : props.contacts.slice(0, 5)))
const avatarPalette = ['#0EA5E9', '#0D9488', '#6D28D9', '#2563EB', '#D97706']
const getAvatarBg = (i: number) => avatarPalette[i % avatarPalette.length]
const formatDateTime = (d?: string) => (d ? new Date(d).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : '')
</script>

<template>
  <div class="orgchart-shell" :class="{ 'is-fullscreen': isFullscreen }">
    <!-- Thanh header chuyên dụng của tab Cấu trúc (Sơ đồ tổ chức / Hoạt động + Chỉ xem sơ đồ / Chỉnh sửa / Hoàn tất / Thao tác) -->
    <div class="orgchart-toolbar px-4 py-2 border-b bg-surface d-flex flex-wrap align-center justify-space-between gap-3">
      <div class="d-flex align-center gap-2">
        <VBtn
          size="small"
          :variant="chartSubTab === 'ORG_CHART' ? 'flat' : 'text'"
          :color="chartSubTab === 'ORG_CHART' ? 'primary' : 'default'"
          class="text-none font-weight-bold px-3"
          @click="chartSubTab = 'ORG_CHART'"
        >
          SƠ ĐỒ TỔ CHỨC
        </VBtn>
        <VBtn
          size="small"
          :variant="chartSubTab === 'ACTIVITIES' ? 'flat' : 'text'"
          :color="chartSubTab === 'ACTIVITIES' ? 'primary' : 'default'"
          class="text-none font-weight-bold px-3"
          @click="chartSubTab = 'ACTIVITIES'"
        >
          HOẠT ĐỘNG ({{ activities.length }})
        </VBtn>
      </div>

      <div v-if="chartSubTab === 'ORG_CHART'" class="d-flex flex-wrap align-center gap-2">
        <VSwitch
          v-model="showChartOnly"
          label="Chỉ xem sơ đồ"
          color="primary"
          density="compact"
          hide-details
          class="me-2"
        />

        <VBtn
          v-if="!isEditMode"
          size="small"
          variant="outlined"
          color="primary"
          prepend-icon="ri-edit-line"
          class="text-none"
          @click="isEditMode = true"
        >
          Chỉnh sửa
        </VBtn>
        <VBtn
          v-else
          size="small"
          variant="flat"
          color="primary"
          prepend-icon="ri-check-line"
          class="text-none"
          :loading="isSaving"
          @click="saveOrgChart(true)"
        >
          Hoàn tất
        </VBtn>

        <VMenu location="bottom end">
          <template #activator="{ props: mp }">
            <VBtn v-bind="mp" size="small" variant="tonal" color="primary" append-icon="ri-arrow-down-s-line" class="text-none">
              Thao tác
            </VBtn>
          </template>
          <VList density="compact">
            <VListItem prepend-icon="ri-sticky-note-add-line" title="Thêm ghi chú dán (Sticky Note)" @click="noteDialog = true" />
            <VListItem prepend-icon="ri-git-branch-line" title="Thêm mũi tên quan hệ đặc biệt" @click="edgeForm.fromId = nodes[0]?.id || ''; edgeForm.toId = nodes[1]?.id || ''; edgeDialog = true" />
            <VListItem prepend-icon="ri-layout-masonry-line" title="Tự động căn chỉnh sơ đồ" @click="autoLayout" />
            <VDivider class="my-1" />
            <VListItem prepend-icon="ri-save-line" title="Lưu sơ đồ ngay" @click="saveOrgChart(false)" />
          </VList>
        </VMenu>
      </div>
    </div>

    <!-- TAB CON 2: HOẠT ĐỘNG TỔ CHỨC -->
    <div v-if="chartSubTab === 'ACTIVITIES'" class="pa-5 overflow-y-auto flex-grow-1" style="background: rgba(var(--v-theme-on-surface), 0.02);">
      <VCard class="pa-4 rounded-lg border mx-auto" max-width="860" elevation="0">
        <h6 class="text-subtitle-1 font-weight-bold mb-3">Lịch sử hoạt động &amp; điểm chạm của {{ account.companyName }}</h6>
        <div v-if="activities.length === 0" class="py-8 text-center text-body-2 text-medium-emphasis">
          Chưa có hoạt động nào được ghi nhận cho tổ chức này.
        </div>
        <div v-for="a in activities" :key="a.id" class="pa-3 rounded-lg border mb-3">
          <div class="d-flex justify-space-between align-center mb-1">
            <strong class="text-body-2">{{ a.title }}</strong>
            <span class="text-caption text-medium-emphasis">{{ formatDateTime(a.occurredAt || a.createdAt) }}</span>
          </div>
          <div class="text-body-2 text-medium-emphasis">{{ a.summary }}</div>
          <div class="text-caption mt-1">Bởi: <strong>{{ a.userName }}</strong></div>
        </div>
      </VCard>
    </div>

    <!-- TAB CON 1: BỐ CỤC 2 PHẦN (CỘT DANH MỤC 270px TRÁI + CANVAS SƠ ĐỒ SVG PHẢI) -->
    <div v-else class="orgchart-body">
      <!-- A. CỘT BÊN TRÁI (~270px) -->
      <aside v-show="!showChartOnly" class="orgchart-sidebar border-e bg-surface">
        <!-- 1. Liên hệ (Contacts) -->
        <div class="sidebar-block pa-3 border-b">
          <div class="d-flex align-center justify-space-between mb-2">
            <span class="text-caption font-weight-bold text-uppercase text-medium-emphasis">Liên hệ ({{ contacts.length }})</span>
            <VBtn size="x-small" variant="text" color="primary" prepend-icon="ri-add-line" class="text-none" @click="emit('add-contact')">Thêm</VBtn>
          </div>
          <div v-for="(c, idx) in visibleContactsSidebar" :key="c.id" class="dir-row">
            <VAvatar size="30" :color="getAvatarBg(idx)" class="text-white font-weight-bold text-caption flex-shrink-0">
              {{ initialsOf(c.fullName) }}
            </VAvatar>
            <div class="flex-grow-1 overflow-hidden">
              <div class="text-body-2 font-weight-semibold text-truncate">{{ c.fullName }}</div>
              <div class="text-caption text-medium-emphasis text-truncate">{{ c.titleOrRole || 'Liên hệ' }}</div>
            </div>
            <div class="d-flex align-center flex-shrink-0">
              <VBtn icon="ri-add-circle-line" size="x-small" variant="text" color="primary" title="Thêm vào sơ đồ" @click="addContactToChart(c)" />
              <VBtn icon="ri-crosshair-2-line" size="x-small" variant="text" color="secondary" title="Định vị trên sơ đồ" @click="locateNode(null, c.id)" />
            </div>
          </div>
          <VBtn
            v-if="contacts.length > 5"
            size="x-small"
            variant="text"
            color="primary"
            block
            class="mt-1 text-none"
            @click="showAllContacts = !showAllContacts"
          >
            {{ showAllContacts ? 'Thu gọn' : `Xem thêm (${contacts.length - 5})` }}
          </VBtn>
        </div>

        <!-- 2. Vị trí đang tuyển (Vacant positions) -->
        <div class="sidebar-block pa-3 border-b">
          <div class="d-flex align-center justify-space-between mb-2">
            <span class="text-caption font-weight-bold text-uppercase text-medium-emphasis">Vị trí đang tuyển ({{ vacantPositions.length }})</span>
            <VBtn size="x-small" variant="text" color="primary" prepend-icon="ri-add-line" class="text-none" @click="vacantDialog = true">Thêm</VBtn>
          </div>
          <div v-for="v in vacantPositions" :key="v.id" class="dir-row">
            <VAvatar size="30" color="warning" variant="tonal" class="flex-shrink-0">
              <VIcon icon="ri-user-search-line" size="16" />
            </VAvatar>
            <div class="flex-grow-1 overflow-hidden">
              <div class="text-body-2 font-weight-semibold text-truncate">{{ v.title }}</div>
              <div class="text-caption text-warning">{{ v.status }}</div>
            </div>
            <div class="d-flex align-center flex-shrink-0">
              <VBtn icon="ri-add-circle-line" size="x-small" variant="text" color="primary" title="Thêm vào sơ đồ" @click="addVacantToChart(v)" />
              <VBtn icon="ri-crosshair-2-line" size="x-small" variant="text" color="secondary" title="Định vị trên sơ đồ" @click="locateNode(v.nodeId)" />
            </div>
          </div>
        </div>

        <!-- 3. Đơn vị / Phòng ban (Units) -->
        <div class="sidebar-block pa-3">
          <div class="d-flex align-center justify-space-between mb-2">
            <span class="text-caption font-weight-bold text-uppercase text-medium-emphasis">Đơn vị / Phòng ban ({{ units.length }})</span>
            <VBtn size="x-small" variant="text" color="primary" prepend-icon="ri-add-line" class="text-none" @click="unitDialog = true">Thêm</VBtn>
          </div>
          <div v-for="u in units" :key="u.id" class="dir-row">
            <VAvatar size="30" style="background: #DBEAFE; color: #2563EB;" class="flex-shrink-0">
              <VIcon icon="ri-community-line" size="16" />
            </VAvatar>
            <div class="flex-grow-1 overflow-hidden">
              <div class="text-body-2 font-weight-semibold text-truncate">{{ u.name }}</div>
              <div class="text-caption text-medium-emphasis text-truncate">{{ u.subtitle || 'Phòng ban' }}</div>
            </div>
            <div class="d-flex align-center flex-shrink-0">
              <VBtn icon="ri-add-circle-line" size="x-small" variant="text" color="primary" title="Thêm vào sơ đồ" @click="addUnitToChart(u)" />
              <VBtn icon="ri-crosshair-2-line" size="x-small" variant="text" color="secondary" title="Định vị trên sơ đồ" @click="locateNode(u.nodeId)" />
            </div>
          </div>
        </div>
      </aside>

      <!-- B. BẢNG SƠ ĐỒ BÊN PHẢI (INTERACTIVE SVG + DRAG/PAN/ZOOM CANVAS) -->
      <div
        class="orgchart-canvas-viewport"
        :class="{ 'with-grid': showGrid, 'pan-cursor': panMode || isPanning }"
        @mousedown="onCanvasMouseDown"
        @mousemove="onCanvasMouseMove"
        @mouseup="onCanvasMouseUp"
        @mouseleave="onCanvasMouseUp"
      >
        <div
          class="canvas-stage"
          :style="{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }"
        >
          <!-- SVG OVERLAY ĐỒNG BỘ TỌA ĐỘ 100%: ĐƯỜNG PHÂN CẤP + MŨI TÊN NÉT ĐỨT + NHÃN PILL -->
          <svg class="canvas-svg" width="1600" height="1000" viewBox="0 0 1600 1000">
            <defs>
              <marker id="arrow-teal" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#0D9488" />
              </marker>
              <marker id="arrow-purple" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#6D28D9" />
              </marker>
              <marker id="arrow-slate" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748B" />
              </marker>
            </defs>

            <!-- 1. Đường kẻ phân cấp trực giao (Hierarchy lines) -->
            <path
              v-for="hp in hierarchyPaths"
              :key="hp.id"
              :d="hp.d"
              fill="none"
              stroke="#CBD5E1"
              stroke-width="2"
              stroke-linejoin="round"
            />

            <!-- 2. Đường nối mảnh từ Sticky Note sang thẻ Node -->
            <line
              v-for="nl in noteLinks"
              :key="nl.id"
              :x1="nl.x1"
              :y1="nl.y1"
              :x2="nl.x2"
              :y2="nl.y2"
              :stroke="nl.color"
              stroke-width="1.5"
              stroke-dasharray="4 4"
            />

            <!-- 3. Mũi tên mối quan hệ đặc biệt nét đứt (Dashed Relationship Arrows) -->
            <path
              v-for="ar in relationshipArrows"
              :key="ar.id"
              :d="ar.d"
              fill="none"
              :stroke="ar.color"
              stroke-width="2.2"
              stroke-dasharray="6 5"
              :marker-end="`url(#${ar.markerId})`"
            />
          </svg>

          <!-- NHÃN PILL TRÊN MŨI TÊN QUAN HỆ (ĐẶT ĐÚNG TRUNG ĐIỂM ĐƯỜNG CONG, KHÔNG ĐÈ CHỮ THẺ) -->
          <div
            v-for="ar in relationshipArrows"
            :key="`lbl-${ar.id}`"
            class="edge-pill"
            :style="{
              left: `${ar.labelX}px`,
              top: `${ar.labelY}px`,
              backgroundColor: ar.color,
            }"
          >
            <span>{{ ar.label }}</span>
            <button v-if="isEditMode" type="button" class="edge-del-btn" title="Xóa mũi tên" @click.stop="removeEdge(ar.id)">×</button>
          </div>

          <!-- CÁC THẺ NODE (PERSON / UNIT / VACANT) -->
          <div
            v-for="n in visibleNodes"
            :key="n.id"
            class="org-card"
            :class="[
              `kind-${n.kind.toLowerCase()}`,
              { 'is-highlighted': highlightedNodeId === n.id, 'is-draggable': isEditMode && !panMode },
            ]"
            :style="{ left: `${n.x}px`, top: `${n.y}px`, width: `${NODE_W}px`, minHeight: `${getNodeH(n)}px` }"
            @mousedown="onItemMouseDown('node', n, $event)"
          >
            <!-- Nút sửa / xóa nhanh khi ở chế độ Chỉnh sửa -->
            <div v-if="isEditMode" class="card-quick-actions">
              <button type="button" title="Chỉnh sửa thẻ" @click.stop="openEditNode(n)">
                <VIcon icon="ri-edit-line" size="13" />
              </button>
              <button type="button" title="Gỡ khỏi sơ đồ" @click.stop="removeNode(n.id)">
                <VIcon icon="ri-close-line" size="13" />
              </button>
            </div>

            <!-- Kiểu 1: Thẻ cá nhân / liên hệ -->
            <template v-if="n.kind === 'PERSON'">
              <div class="d-flex align-center gap-3">
                <div class="person-avatar" :style="{ backgroundColor: n.avatarColor || '#0EA5E9' }">
                  {{ n.initials || initialsOf(n.title) }}
                </div>
                <div class="flex-grow-1 overflow-hidden">
                  <div class="font-weight-bold text-body-2 text-truncate text-high-emphasis">{{ n.title }}</div>
                  <div class="text-caption text-medium-emphasis text-truncate">{{ n.subtitle }}</div>
                </div>
              </div>
              <div class="d-flex align-center justify-space-between mt-3">
                <span v-if="n.roleBadge" class="role-pill" :class="`tone-${n.roleTone || 'influencer'}`">
                  {{ n.roleBadge }}
                </span>
                <span v-else />
                <button
                  v-if="childCountOf(n.id) > 0"
                  type="button"
                  class="branch-counter"
                  :title="collapsedIds.has(n.id) ? 'Mở rộng nhánh con' : 'Thu gọn nhánh con'"
                  @click.stop="toggleCollapse(n.id)"
                >
                  {{ childCountOf(n.id) }}
                  <VIcon :icon="collapsedIds.has(n.id) ? 'ri-arrow-down-s-line' : 'ri-arrow-up-s-line'" size="13" />
                </button>
              </div>
            </template>

            <!-- Kiểu 2: Thẻ phòng ban / đơn vị -->
            <template v-else-if="n.kind === 'UNIT'">
              <div class="d-flex align-center gap-2 mb-1">
                <VIcon icon="ri-building-4-line" size="16" color="primary" />
                <div class="font-weight-bold text-body-2 text-truncate" style="color: #1E293B; letter-spacing: 0.3px;">
                  {{ n.title }}
                </div>
              </div>
              <div class="text-caption text-medium-emphasis text-truncate mb-2">{{ n.subtitle || 'Đơn vị trực thuộc' }}</div>
              <div class="d-flex justify-end">
                <button
                  v-if="childCountOf(n.id) > 0"
                  type="button"
                  class="branch-counter"
                  @click.stop="toggleCollapse(n.id)"
                >
                  {{ childCountOf(n.id) }}
                  <VIcon :icon="collapsedIds.has(n.id) ? 'ri-arrow-down-s-line' : 'ri-arrow-up-s-line'" size="13" />
                </button>
              </div>
            </template>

            <!-- Kiểu 3: Thẻ vị trí đang tuyển (Vacant position) -->
            <template v-else>
              <div class="d-flex align-center gap-2 mb-1">
                <VAvatar size="28" color="warning" variant="tonal">
                  <VIcon icon="ri-user-add-line" size="15" />
                </VAvatar>
                <div class="flex-grow-1 overflow-hidden">
                  <div class="font-weight-bold text-body-2 text-truncate">{{ n.title }}</div>
                  <div class="text-caption text-warning font-weight-medium">{{ n.subtitle || 'Vị trí đang tuyển (Hiring)' }}</div>
                </div>
              </div>
            </template>
          </div>

          <!-- CÁC GIẤY GHI CHÚ DÁN (STICKY NOTES) ĐỘC LẬP CẠNH NODE -->
          <div
            v-for="note in stickyNotes"
            :key="note.id"
            class="sticky-card"
            :class="[`sticky-${note.tone}`, { 'is-draggable': isEditMode && !panMode }]"
            :style="{ left: `${note.x}px`, top: `${note.y}px` }"
            @mousedown="onItemMouseDown('note', note, $event)"
          >
            <div class="d-flex align-start justify-space-between gap-2">
              <div class="d-flex align-start gap-2">
                <VIcon icon="ri-sticky-note-2-line" size="15" class="mt-0.5 flex-shrink-0" :color="note.tone === 'mint' ? '#15803D' : '#CA8A04'" />
                <span class="text-caption font-weight-medium" style="line-height: 1.45;">{{ note.text }}</span>
              </div>
              <button v-if="isEditMode" type="button" class="sticky-del" title="Xóa ghi chú" @click.stop="removeNote(note.id)">×</button>
            </div>
          </div>
        </div>

        <!-- THANH ĐIỀU KHIỂN THU PHÓNG / PAN / FULLSCREEN / LƯỚI Ở GÓC DƯỚI PHẢI -->
        <div class="canvas-controls elevation-2">
          <VBtn
            :icon="panMode ? 'ri-hand' : 'ri-drag-move-2-line'"
            size="x-small"
            :variant="panMode ? 'flat' : 'text'"
            :color="panMode ? 'primary' : 'default'"
            title="Kéo trượt bảng sơ đồ (Pan)"
            @click="panMode = !panMode"
          />
          <VDivider vertical class="mx-1" />
          <VBtn icon="ri-subtract-line" size="x-small" variant="text" title="Thu nhỏ" @click="zoomOut" />
          <button type="button" class="zoom-label" title="Đặt lại 100%" @click="resetView">{{ Math.round(zoom * 100) }}%</button>
          <VBtn icon="ri-add-line" size="x-small" variant="text" title="Phóng to" @click="zoomIn" />
          <VDivider vertical class="mx-1" />
          <VBtn
            :icon="isFullscreen ? 'ri-fullscreen-exit-line' : 'ri-fullscreen-line'"
            size="x-small"
            variant="text"
            title="Phóng to toàn màn hình"
            @click="isFullscreen = !isFullscreen"
          />
          <VBtn
            icon="ri-grid-line"
            size="x-small"
            :variant="showGrid ? 'tonal' : 'text'"
            :color="showGrid ? 'primary' : 'default'"
            title="Bật/tắt lưới nền"
            @click="showGrid = !showGrid"
          />
        </div>
      </div>
    </div>

    <!-- Dialog Thêm Vị trí đang tuyển -->
    <VDialog v-model="vacantDialog" max-width="460">
      <VCard class="pa-5 rounded-lg">
        <h6 class="text-h6 font-weight-bold mb-3">Thêm Vị trí đang tuyển (Vacant Position)</h6>
        <VTextField v-model="vacantForm.title" label="Tên vị trí *" placeholder="VD: Kế toán trưởng, Trưởng ban công nghệ" variant="outlined" density="comfortable" class="mb-3" />
        <VSelect v-model="vacantForm.parentId" :items="nodes" item-title="title" item-value="id" label="Trực thuộc đơn vị / quản lý" variant="outlined" density="comfortable" clearable />
        <div class="d-flex justify-end gap-2 mt-4">
          <VBtn variant="text" @click="vacantDialog = false">Hủy</VBtn>
          <VBtn color="primary" @click="createVacant">Thêm vào sơ đồ</VBtn>
        </div>
      </VCard>
    </VDialog>

    <!-- Dialog Thêm Phòng ban / Đơn vị -->
    <VDialog v-model="unitDialog" max-width="460">
      <VCard class="pa-5 rounded-lg">
        <h6 class="text-h6 font-weight-bold mb-3">Thêm Đơn vị / Phòng ban (Unit)</h6>
        <VTextField v-model="unitForm.name" label="Tên đơn vị / phòng ban *" placeholder="VD: Ban công nghệ, Phòng mua hàng" variant="outlined" density="comfortable" class="mb-3" />
        <VTextField v-model="unitForm.subtitle" label="Mô tả chức năng ngắn" variant="outlined" density="comfortable" class="mb-3" />
        <VSelect v-model="unitForm.parentId" :items="nodes" item-title="title" item-value="id" label="Trực thuộc cấp trên" variant="outlined" density="comfortable" clearable />
        <div class="d-flex justify-end gap-2 mt-4">
          <VBtn variant="text" @click="unitDialog = false">Hủy</VBtn>
          <VBtn color="primary" @click="createUnit">Thêm đơn vị</VBtn>
        </div>
      </VCard>
    </VDialog>

    <!-- Dialog Thêm Ghi chú dán (Sticky Note) -->
    <VDialog v-model="noteDialog" max-width="480">
      <VCard class="pa-5 rounded-lg">
        <h6 class="text-h6 font-weight-bold mb-3">Thêm Ghi chú dán (Sticky Note)</h6>
        <VSelect v-model="noteForm.targetNodeId" :items="nodes" item-title="title" item-value="id" label="Gắn cạnh thẻ nhân sự / đơn vị" variant="outlined" density="comfortable" class="mb-3" clearable />
        <VSelect v-model="noteForm.tone" :items="[{ title: 'Vàng nhạt (Lưu ý lịch làm việc)', value: 'yellow' }, { title: 'Xanh bạc hà (Mối quan tâm / Động lực)', value: 'mint' }]" label="Màu giấy ghi chú" variant="outlined" density="comfortable" class="mb-3" />
        <VTextarea v-model="noteForm.text" label="Nội dung ghi chú *" placeholder="VD: Thường làm việc buổi sáng, quan tâm chuyển đổi số..." rows="2" variant="outlined" density="comfortable" />
        <div class="d-flex justify-end gap-2 mt-4">
          <VBtn variant="text" @click="noteDialog = false">Hủy</VBtn>
          <VBtn color="primary" @click="createStickyNote">Dán lên sơ đồ</VBtn>
        </div>
      </VCard>
    </VDialog>

    <!-- Dialog Thêm Mũi tên mối quan hệ đặc biệt -->
    <VDialog v-model="edgeDialog" max-width="500">
      <VCard class="pa-5 rounded-lg">
        <h6 class="text-h6 font-weight-bold mb-3">Thêm Mũi tên mối quan hệ đặc biệt</h6>
        <VSelect v-model="edgeForm.fromId" :items="nodes" item-title="title" item-value="id" label="Từ thẻ (Node nguồn) *" variant="outlined" density="comfortable" class="mb-3" />
        <VSelect v-model="edgeForm.toId" :items="nodes" item-title="title" item-value="id" label="Đến thẻ (Node đích) *" variant="outlined" density="comfortable" class="mb-3" />
        <VTextField v-model="edgeForm.label" label="Nhãn mối quan hệ *" placeholder="VD: Kiểm tra đáp ứng, Chịu trách nhiệm hợp đồng..." variant="outlined" density="comfortable" class="mb-3" />
        <VSelect
          v-model="edgeForm.color"
          :items="[
            { title: 'Xanh ngọc (Kiểm tra / Phối hợp)', value: '#0D9488' },
            { title: 'Tím đậm (Trách nhiệm hợp đồng / Phê duyệt)', value: '#6D28D9' },
            { title: 'Xám xanh (Quan hệ tham khảo)', value: '#64748B' },
          ]"
          label="Màu mũi tên & nhãn pill"
          variant="outlined"
          density="comfortable"
        />
        <div class="d-flex justify-end gap-2 mt-4">
          <VBtn variant="text" @click="edgeDialog = false">Hủy</VBtn>
          <VBtn color="primary" @click="createEdge">Vẽ mũi tên</VBtn>
        </div>
      </VCard>
    </VDialog>

    <!-- Dialog Chỉnh sửa thẻ Node -->
    <VDialog v-model="editNodeDialog" max-width="480">
      <VCard v-if="editingNode" class="pa-5 rounded-lg">
        <h6 class="text-h6 font-weight-bold mb-3">Chỉnh sửa thẻ trên sơ đồ</h6>
        <VTextField v-model="editingNode.title" label="Tên hiển thị *" variant="outlined" density="comfortable" class="mb-3" />
        <VTextField v-model="editingNode.subtitle" label="Chức danh / Mô tả ngắn" variant="outlined" density="comfortable" class="mb-3" />
        <VSelect
          v-if="editingNode.kind === 'PERSON'"
          v-model="editingNode.roleTone"
          :items="[
            { title: 'Người ra quyết định (Viền đỏ/hồng)', value: 'decision' },
            { title: 'Người có ảnh hưởng (Viền xanh lá)', value: 'influencer' },
          ]"
          label="Nhãn vai trò"
          variant="outlined"
          density="comfortable"
          class="mb-3"
          @update:model-value="v => editingNode && (editingNode.roleBadge = v === 'decision' ? 'Người ra quyết định' : 'Người có ảnh hưởng')"
        />
        <VSelect v-model="editingNode.parentId" :items="nodes.filter(x => x.id !== editingNode?.id)" item-title="title" item-value="id" label="Cấp trên trực tiếp" variant="outlined" density="comfortable" clearable />
        <div class="d-flex justify-end gap-2 mt-4">
          <VBtn variant="text" @click="editNodeDialog = false">Hủy</VBtn>
          <VBtn color="primary" @click="applyEditNode">Cập nhật thẻ</VBtn>
        </div>
      </VCard>
    </VDialog>

    <VSnackbar v-model="toast.show" :color="toast.color" timeout="2400" location="top end">
      {{ toast.text }}
    </VSnackbar>
  </div>
</template>

<style scoped>
.orgchart-shell {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 70px);
  background: #fff;
}
.orgchart-shell.is-fullscreen {
  position: fixed;
  inset: 0;
  z-index: 2500;
  height: 100vh;
}
.orgchart-body {
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.orgchart-sidebar {
  width: 270px;
  flex-shrink: 0;
  overflow-y: auto;
}
.dir-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 4px;
  border-radius: 8px;
  transition: background 0.15s;
}
.dir-row:hover {
  background: rgba(37, 99, 235, 0.05);
}
.orgchart-canvas-viewport {
  position: relative;
  flex: 1;
  overflow: hidden;
  background-color: #ffffff;
  user-select: none;
}
.orgchart-canvas-viewport.with-grid {
  background-image: radial-gradient(#CBD5E1 1px, transparent 1px);
  background-size: 20px 20px;
}
.orgchart-canvas-viewport.pan-cursor {
  cursor: grab;
}
.canvas-stage {
  position: absolute;
  top: 0;
  left: 0;
  width: 1600px;
  height: 1000px;
  transform-origin: 0 0;
}
.canvas-svg {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: visible;
}
.org-card {
  position: absolute;
  background: #ffffff;
  color: #0F172A;
  border: 1.5px solid #E2E8F0;
  border-radius: 12px;
  padding: 12px 14px;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.06);
  transition: box-shadow 0.15s, border-color 0.15s;
  z-index: 2;
}
.org-card :deep(.text-high-emphasis) { color: #0F172A !important; }
.org-card :deep(.text-medium-emphasis) { color: #64748B !important; }
.org-card.is-draggable {
  cursor: move;
}
.org-card:hover {
  border-color: #2563EB;
  box-shadow: 0 8px 20px rgba(37, 99, 235, 0.14);
}
.org-card.is-highlighted {
  border-color: #2563EB;
  box-shadow: 0 0 0 4px rgba(37, 99, 235, 0.25);
}
.org-card.kind-unit {
  background: #F8FAFC;
  border-top: 3px solid #2563EB;
}
.org-card.kind-vacant {
  border: 1.5px dashed #F59E0B;
  background: #FFFBEB;
}
.card-quick-actions {
  position: absolute;
  top: -10px;
  right: 8px;
  display: flex;
  gap: 4px;
  opacity: 0;
  transition: opacity 0.15s;
}
.org-card:hover .card-quick-actions {
  opacity: 1;
}
.card-quick-actions button {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 1px solid #E2E8F0;
  background: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: #475569;
}
.card-quick-actions button:hover {
  background: #DBEAFE;
  color: #2563EB;
}
.person-avatar {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  color: #fff;
  font-weight: 700;
  font-size: 13px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.role-pill {
  display: inline-flex;
  align-items: center;
  font-size: 11px;
  font-weight: 600;
  padding: 2px 9px;
  border-radius: 999px;
  border: 1px solid transparent;
}
.role-pill.tone-decision {
  background: #FFF1F2;
  color: #BE123C;
  border-color: #FECDD3;
}
.role-pill.tone-influencer {
  background: #F0FDF4;
  color: #15803D;
  border-color: #BBF7D0;
}
.branch-counter {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 11px;
  font-weight: 700;
  color: #475569;
  background: #F1F5F9;
  border: 1px solid #E2E8F0;
  border-radius: 6px;
  padding: 1px 6px;
  cursor: pointer;
}
.branch-counter:hover {
  background: #DBEAFE;
  color: #2563EB;
}
.sticky-card {
  position: absolute;
  width: 215px;
  padding: 10px 12px;
  border-radius: 8px;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.08);
  z-index: 3;
}
.sticky-card.is-draggable {
  cursor: move;
}
.sticky-yellow {
  background: #FEF9C3;
  border: 1px solid #FDE047;
  color: #713F12;
}
.sticky-mint {
  background: #DCFCE7;
  border: 1px solid #86EFAC;
  color: #14532D;
}
.sticky-del {
  border: none;
  background: transparent;
  cursor: pointer;
  font-size: 15px;
  line-height: 1;
  opacity: 0.6;
}
.sticky-del:hover {
  opacity: 1;
}
.edge-pill {
  position: absolute;
  transform: translate(-50%, -50%);
  color: #fff;
  font-size: 11.5px;
  font-weight: 600;
  padding: 4px 12px;
  border-radius: 999px;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  box-shadow: 0 3px 10px rgba(15, 23, 42, 0.16);
  z-index: 4;
}
.edge-del-btn {
  border: none;
  background: rgba(255, 255, 255, 0.25);
  color: #fff;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
}
.canvas-controls {
  position: absolute;
  right: 18px;
  bottom: 18px;
  display: inline-flex;
  align-items: center;
  background: #ffffff;
  border: 1px solid #E2E8F0;
  border-radius: 10px;
  padding: 4px 8px;
  z-index: 10;
}
.zoom-label {
  border: none;
  background: transparent;
  font-size: 12px;
  font-weight: 700;
  color: #334155;
  min-width: 44px;
  text-align: center;
  cursor: pointer;
}
</style>
